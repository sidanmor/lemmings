import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { hostname } from 'node:os';
import { lstat, open, readFile, readlink, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, parse, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { FSStorageProvider } from '../storage/fs-storage-provider.js';
import { withStorageFileLock } from '../storage/with-file-lock.js';
import { objectiveFile, validateObjectiveContract, type AcceptanceEvidence, type ObjectiveContract } from './objective-contract.js';
import type { SuperAgentSwarmUsage } from './swarm.js';

const exec = promisify(execFile);
const idPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export interface ObjectiveAssignment {
  id: number;
  text: string;
  from?: string;
  target?: string;
  exclude?: string;
  independentOf?: number;
  owner?: string;
  state: 'queued' | 'working' | 'done' | 'withdrawn';
  result?: string;
  recovery?: ObjectiveAssignmentRecovery;
}

/** Recorder-owned evidence, never a peer's declaration of the files it read. */
export interface ObjectiveAssignmentRecovery {
  schema: 'whole-workspace/v1' | 'restricted-files/v1';
  workspace: Record<string, string>;
  contextHash: string;
  assignmentHash: string;
  dependencies: number[];
  owner: string;
  completedEvent: number;
  unsafeReasons: string[];
}

export interface ObjectiveRecoveryPlan {
  changedFiles: string[];
  retained: { id: number; coverage: 'exact-whole-workspace' | 'verified-file-reads' }[];
  invalidated: { id: number; reasons: string[] }[];
}

export interface ObjectiveEvent {
  sequence: number;
  timestamp: string;
  type: string;
  data: Record<string, unknown>;
}

export interface ObjectiveCheckpoint {
  schema: 'lemmings-objective/v1';
  id: string;
  objective: string;
  workingDirectory: string;
  status: 'running' | 'failed' | 'completed';
  phase: 'work' | 'synthesis' | 'verification';
  revision: number;
  nextPeer: number;
  assignments: ObjectiveAssignment[];
  knowledge: { from: string; text: string }[];
  baseline: Record<string, string>;
  workspace: Record<string, string>;
  readOnlyFiles?: string[];
  contract?: ObjectiveContract;
  limits: { maxDurationMs?: number; maxTokens?: number; maxEstimatedCost?: number };
  usage: SuperAgentSwarmUsage;
  events: ObjectiveEvent[];
  acceptance?: AcceptanceEvidence[];
  answer?: string;
  error?: string;
}

interface StoredRun {
  checkpoint?: ObjectiveCheckpoint;
  owner?: { pid: number; host: string; token: string };
}

export function validateObjectiveId(id: string): void {
  if (!idPattern.test(id) || reserved.test(id)) throw new Error('Objective ID must be 1-80 lowercase letters, digits or hyphens, not a reserved device name.');
}

export function validateObjectiveCheckpoint(value: unknown): asserts value is ObjectiveCheckpoint {
  if (!value || typeof value !== 'object') throw new Error('Invalid objective checkpoint.');
  const v = value as Partial<ObjectiveCheckpoint>;
  if (v.schema !== 'lemmings-objective/v1' || typeof v.id !== 'string' || typeof v.objective !== 'string' || !v.objective.trim() ||
      typeof v.workingDirectory !== 'string' || !['running', 'failed', 'completed'].includes(v.status ?? '') ||
      !['work', 'synthesis', 'verification'].includes(v.phase ?? '') || !Number.isSafeInteger(v.revision) || v.revision! < 0 || v.revision! > 2 ||
      !Number.isSafeInteger(v.nextPeer) || v.nextPeer! < 1 || !Array.isArray(v.assignments) || v.assignments.length > 24 ||
      !Array.isArray(v.knowledge) || !Array.isArray(v.events) || !v.usage || !v.limits) {
    throw new Error('Invalid or unsupported objective checkpoint.');
  }
  validateObjectiveId(v.id);
  const ids = new Set<number>();
  for (const a of v.assignments) {
    if (!a || !Number.isSafeInteger(a.id) || a.id < 1 || ids.has(a.id) || typeof a.text !== 'string' ||
        !['queued', 'working', 'done', 'withdrawn'].includes(a.state) || (a.state === 'done' && typeof a.result !== 'string') ||
        ['from', 'target', 'exclude', 'owner', 'result'].some(key => a[key as keyof ObjectiveAssignment] !== undefined && typeof a[key as keyof ObjectiveAssignment] !== 'string')) {
      throw new Error('Invalid checkpoint assignment.');
    }
    ids.add(a.id);
  }
  if (v.assignments.some(a => a.independentOf !== undefined && (!ids.has(a.independentOf) || a.independentOf >= a.id))) {
    throw new Error('Invalid checkpoint assignment dependency.');
  }
  for (const note of v.knowledge) if (!note || typeof note.from !== 'string' || typeof note.text !== 'string') throw new Error('Invalid checkpoint knowledge.');
  for (const map of [v.workspace, v.baseline]) {
    if (!map || typeof map !== 'object' || Array.isArray(map) ||
        Object.values(map).some(hash => typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash))) throw new Error('Invalid checkpoint workspace.');
  }
  for (const [index, event] of v.events.entries()) {
    if (!event || event.sequence !== index + 1 || !Number.isFinite(Date.parse(event.timestamp)) ||
        typeof event.type !== 'string' || !event.data || typeof event.data !== 'object') throw new Error('Invalid objective event.');
  }
  for (const field of ['inputTokens', 'outputTokens', 'totalTokens', 'unpricedUsageEvents', 'elapsedMs', 'estimatedCost'] as const) {
    if (typeof v.usage[field] !== 'number' || !Number.isFinite(v.usage[field]) || v.usage[field] < 0) throw new Error('Invalid checkpoint usage.');
  }
  for (const [key, limit] of Object.entries(v.limits)) {
    if (limit === undefined) continue;
    if (!['maxDurationMs', 'maxTokens', 'maxEstimatedCost'].includes(key) || typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
      throw new Error('Invalid checkpoint limits.');
    }
  }
  if (v.contract !== undefined) validateObjectiveContract(v.contract);
}

/** Atomic snapshots with a short cross-process CAS lock and a live-process run owner. */
export class ObjectiveRunStore {
  private readonly storage: FSStorageProvider;
  readonly directory: string;

  constructor(directory: string) {
    this.directory = resolve(directory);
    this.storage = new FSStorageProvider();
  }

  private file(id: string): string {
    validateObjectiveId(id);
    return join(this.directory, `${id}.json`);
  }

  private async readStored(id: string): Promise<StoredRun | undefined> {
    const target = this.file(id);
    let current = parse(target).root;
    for (const part of relative(current, target).split(/[\\/]/)) {
      current = join(current, part);
      try {
        if ((await lstat(current)).isSymbolicLink()) throw new Error('Objective storage cannot traverse a symbolic link or junction.');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
    const content = await this.storage.read(target);
    if (content === undefined) return undefined;
    const value: unknown = JSON.parse(content);
    if (!value || typeof value !== 'object') throw new Error('Invalid objective run record.');
    const record = value as StoredRun;
    if (record.checkpoint !== undefined) {
      validateObjectiveCheckpoint(record.checkpoint);
      if (record.checkpoint.id !== id) throw new Error('Objective checkpoint ID mismatch.');
    }
    if (record.owner && (!Number.isSafeInteger(record.owner.pid) || record.owner.pid < 1 ||
        typeof record.owner.host !== 'string' || typeof record.owner.token !== 'string')) throw new Error('Invalid objective run owner.');
    return record;
  }

  async read(id: string): Promise<ObjectiveCheckpoint> {
    const value = (await this.readStored(id))?.checkpoint;
    if (!value) throw new Error(`No checkpoint for objective "${id}".`);
    return value;
  }

  async withRun<T>(id: string, resume: boolean, action: (
    saved: ObjectiveCheckpoint | undefined, save: (checkpoint: ObjectiveCheckpoint) => Promise<void>,
  ) => Promise<T>): Promise<T> {
    const file = this.file(id);
    await this.readStored(id);
    const token = randomUUID();
    const locked = <R>(fn: () => Promise<R>) => withStorageFileLock(this.storage, this.directory, file, fn);
    const saved = await locked(async () => {
      const record = await this.readStored(id);
      if (record && !resume) throw new Error(`Objective "${id}" already exists. Resume it or use a new ID.`);
      if (!record?.checkpoint && resume) throw new Error(`No checkpoint for objective "${id}".`);
      if (record?.checkpoint?.status === 'completed') throw new Error('This objective is already completed; export its report instead.');
      if (record?.owner) {
        if (record.owner.host !== hostname()) throw new Error('Objective is owned by a different host; ownership must be resolved there.');
        try {
          process.kill(record.owner.pid, 0);
          throw new Error('Objective is already running.');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        }
      }
      await this.storage.write(file, JSON.stringify({ checkpoint: record?.checkpoint, owner: { pid: process.pid, host: hostname(), token } }));
      return record?.checkpoint;
    });
    const save = async (checkpoint: ObjectiveCheckpoint) => {
      validateObjectiveCheckpoint(checkpoint);
      await locked(async () => {
        const record = await this.readStored(id);
        if (record?.owner?.token !== token) throw new Error('Objective run ownership was lost.');
        await this.storage.write(file, JSON.stringify({ ...record, checkpoint }));
      });
    };
    try { return await action(saved, save); }
    finally {
      await locked(async () => {
        const record = await this.readStored(id);
        if (record?.owner?.token !== token) throw new Error('Objective run ownership was lost during cleanup.');
        if (record.checkpoint) await this.storage.write(file, JSON.stringify({ checkpoint: record.checkpoint }));
        else await this.storage.delete(file);
      });
    }
  }
}

/** Hash tracked and nonignored untracked content, without following symlinks. Requires Git. */
export async function snapshotObjectiveWorkspace(root: string, excludedDirectory?: string): Promise<Record<string, string>> {
  const cwd = await realpath(root);
  const { stdout } = await exec('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd, maxBuffer: 16 * 1024 * 1024 });
  const snapshot: Record<string, string> = Object.create(null);
  const excluded = excludedDirectory ? relative(cwd, resolve(excludedDirectory)).replace(/\\/g, '/') : undefined;
  for (const path of [...new Set(stdout.split('\0').filter(Boolean))].sort()) {
    if (excluded && (path === excluded || path.startsWith(`${excluded}/`))) continue;
    try {
      // Check parents before lstat/read so a tracked path cannot traverse a replaced directory.
      const parts = path.split('/');
      const parent = parts.slice(0, -1).join('/');
      if (parent) await objectiveFile(cwd, parent);
      const full = join(cwd, ...parts);
      const stat = await lstat(full);
      if (stat.isDirectory()) throw new Error(`Objective snapshots do not support submodules/directories: ${path}`);
      const content = stat.isSymbolicLink() ? Buffer.from(`symlink:${await readlink(full)}`) : await readFile(full);
      snapshot[path] = createHash('sha256').update(content).update(`:${stat.mode & 0o111}`).digest('hex');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return snapshot;
}

export function sameObjectiveWorkspace(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
}

export function objectiveAssignmentHash(assignment: ObjectiveAssignment): string {
  const { id, text, from, exclude, independentOf, owner, result } = assignment;
  return createHash('sha256').update(JSON.stringify({ id, text, from, exclude, independentOf, owner, result })).digest('hex');
}

/** Pin a regular-file handle and reject replacement or mutation before returning any bytes. */
export async function readObjectiveInput(root: string, path: string): Promise<{ content: string; sha256: string }> {
  const full = await objectiveFile(root, path);
  const before = await lstat(full, { bigint: true });
  if (!before.isFile()) throw new Error(`Restricted input is not a regular file: ${path}`);
  const file = await open(full, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const same = (a: typeof before, b: typeof before, checkChangeTime = true) =>
      a.isFile() && b.isFile() && a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
      a.mode === b.mode && a.mtimeNs === b.mtimeNs && (!checkChangeTime || a.ctimeNs === b.ctimeNs);
    const opened = await file.stat({ bigint: true });
    // Windows may flush a newly-created file's change time on open. Pin that value
    // before reading, while still requiring unchanged identity, size and mtime.
    if (!same(before, opened, process.platform !== 'win32')) throw new Error(`Restricted input changed while opening: ${path}`);
    if (before.size > 1024n * 1024n) throw new Error(`Restricted input exceeds 1 MiB: ${path}`);
    const bytes = await file.readFile();
    const after = await file.stat({ bigint: true });
    await objectiveFile(root, path);
    if (!same(opened, after) || !same(after, await lstat(full, { bigint: true }))) {
      throw new Error(`Restricted input changed while reading: ${path}`);
    }
    return { content: bytes.toString('utf8'), sha256: createHash('sha256').update(bytes).digest('hex') };
  } finally { await file.close(); }
}

/** Fail closed on old/unknown evidence. Cyclic conservative dependencies may be retained together. */
export function planObjectiveRecovery(
  checkpoint: ObjectiveCheckpoint, workspace: Record<string, string>, contextHash: string,
  restrictedInputs?: Record<string, string>,
): ObjectiveRecoveryPlan {
  const changedFiles = [...new Set([...Object.keys(checkpoint.workspace), ...Object.keys(workspace)])]
    .filter(path => checkpoint.workspace[path] !== workspace[path]).sort();
  const reasons = new Map<number, string[]>();
  const ids = new Set(checkpoint.assignments.map(item => item.id));
  for (const item of checkpoint.assignments) {
    const invalid: string[] = [];
    const evidence = item.recovery;
    if (item.state !== 'done') invalid.push(`Assignment was ${item.state}, not completed.`);
    const valid = (evidence?.schema === 'whole-workspace/v1' || evidence?.schema === 'restricted-files/v1') &&
      evidence.workspace && typeof evidence.workspace === 'object' && !Array.isArray(evidence.workspace) &&
      Object.values(evidence.workspace).every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)) &&
      typeof evidence.contextHash === 'string' && typeof evidence.assignmentHash === 'string' &&
      Array.isArray(evidence.dependencies) && evidence.dependencies.every(id => Number.isSafeInteger(id) && ids.has(id) && id !== item.id) &&
      Array.isArray(evidence.unsafeReasons) && evidence.unsafeReasons.every(reason => typeof reason === 'string') &&
      typeof evidence.owner === 'string' && Number.isSafeInteger(evidence.completedEvent) && evidence.completedEvent > 0;
    if (!valid) {
      invalid.push('Missing, invalid or unsupported input/dependency provenance.');
    } else {
      const completion = checkpoint.events[evidence.completedEvent - 1];
      if (evidence.owner !== item.owner || evidence.assignmentHash !== objectiveAssignmentHash(item) ||
          completion?.type !== 'assignment.completed' || completion.data.id !== item.id ||
          completion.data.peer !== item.owner || completion.data.result !== item.result) {
        invalid.push('Assignment completion provenance does not match.');
      }
      if (evidence.contextHash !== contextHash) invalid.push('Execution context changed.');
      if (evidence.schema === 'restricted-files/v1') {
        const reads = checkpoint.events.filter(event => event.sequence < evidence.completedEvent &&
          event.type === 'assignment.input-read' && event.data.id === item.id && event.data.peer === item.owner);
        if (!restrictedInputs || Object.keys(evidence.workspace).some(path => evidence.workspace[path] !== restrictedInputs[path])) {
          invalid.push('Verified file inputs changed or are unavailable.');
        }
        if (reads.some(event => typeof event.data.path !== 'string' || evidence.workspace[event.data.path] !== event.data.sha256) ||
            Object.entries(evidence.workspace).some(([path, hash]) => !reads.some(event => event.data.path === path && event.data.sha256 === hash))) {
          invalid.push('Verified read observation provenance is missing.');
        }
      } else if (!sameObjectiveWorkspace(evidence.workspace, workspace)) invalid.push('Whole-workspace inputs changed.');
      if (checkpoint.events.some(event => event.sequence > evidence.completedEvent &&
          event.type === 'review.completed' && event.data.accepted === false)) {
        invalid.push('Evidence contributed to a rejected artifact.');
      }
      invalid.push(...evidence.unsafeReasons);
    }
    reasons.set(item.id, invalid);
  }
  // Board visibility and reused peer context are overapproximated by recorder-owned dependencies.
  let propagated: boolean;
  do {
    propagated = false;
    for (const item of checkpoint.assignments) {
      const invalid = reasons.get(item.id)!;
      if (invalid.length) continue;
      const dependency = item.recovery!.dependencies.find(id => reasons.get(id)!.length);
      if (dependency !== undefined) {
        invalid.push(`Dependency assignment ${dependency} was invalidated.`);
        propagated = true;
      }
    }
  } while (propagated);
  return {
    changedFiles,
    retained: checkpoint.assignments.filter(item => !reasons.get(item.id)!.length)
      .map(item => ({ id: item.id, coverage: item.recovery!.schema === 'restricted-files/v1' ? 'verified-file-reads' : 'exact-whole-workspace' })),
    invalidated: checkpoint.assignments.filter(item => reasons.get(item.id)!.length)
      .map(item => ({ id: item.id, reasons: reasons.get(item.id)! })),
  };
}

export function objectiveScopeViolations(baseline: Record<string, string>, workspace: Record<string, string>, allowed: string[]): string[] {
  return [...new Set([...Object.keys(baseline), ...Object.keys(workspace)])].filter(path =>
    baseline[path] !== workspace[path] && !allowed.some(scope => {
      const normalized = scope.replace(/\\/g, '/');
      return path === normalized || (normalized.endsWith('/') && path.startsWith(normalized));
    }));
}

export function formatObjectiveReport(checkpoint: ObjectiveCheckpoint): string {
  validateObjectiveCheckpoint(checkpoint);
  return [
    `# Objective ${checkpoint.id}`, '', checkpoint.objective, '',
    `Status: ${checkpoint.status}`, `Estimated cost: $${checkpoint.usage.estimatedCost.toFixed(4)} (not billing)`,
    `Tokens: ${checkpoint.usage.totalTokens}; unpriced usage events: ${checkpoint.usage.unpricedUsageEvents}`, '',
    '## Timeline', ...checkpoint.events.map(event => `${event.sequence}. ${event.timestamp} ${event.type}: ${JSON.stringify(event.data)}`),
    '', '## Acceptance', ...(checkpoint.acceptance ?? []).map(check => `- ${check.id}: ${check.passed ? 'passed' : 'failed'} - ${check.evidence}`),
    '', '## Result', checkpoint.answer ?? checkpoint.error ?? 'No verified result.', '',
  ].join('\n');
}
