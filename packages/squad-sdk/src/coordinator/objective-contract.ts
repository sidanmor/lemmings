import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path';

export type AcceptanceCriterion =
  | { id: string; kind: 'artifact'; path: string; sha256?: string }
  | { id: string; kind: 'command'; command: string; args: string[]; expectedExitCode?: number }
  | { id: string; kind: 'human'; description: string };

export interface ObjectiveContract {
  criteria: AcceptanceCriterion[];
  /** Exact relative files or directory prefixes ending in /. Checked against the Git delta. */
  allowedEditPaths?: string[];
}

export interface AcceptanceEvidence {
  id: string;
  passed: boolean;
  evidence: string;
}

export function validateRelativePath(path: string): void {
  if (typeof path !== 'string' || !path.trim() || isAbsolute(path) || win32.isAbsolute(path) ||
      path.includes('\0') || path.includes(':') || path.split(/[\\/]/).some(part => part === '..' || part === '.')) {
    throw new Error(`Expected a workspace-relative path: ${JSON.stringify(path)}`);
  }
}

/** Refuse symlink/junction traversal, including links that point back into the workspace. */
export async function objectiveFile(root: string, path: string): Promise<string> {
  validateRelativePath(path);
  const base = await realpath(root);
  let current = base;
  for (const part of path.split(/[\\/]/).filter(Boolean)) {
    current = join(current, part);
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) throw new Error(`Objective path contains a symbolic link: ${path}`);
  }
  const rel = relative(base, resolve(current));
  if (rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('Objective path escapes the workspace.');
  return current;
}

export function validateObjectiveContract(value: unknown): asserts value is ObjectiveContract {
  if (!value || typeof value !== 'object' || !('criteria' in value) || !Array.isArray(value.criteria)) {
    throw new Error('An acceptance contract requires a criteria array.');
  }
  const ids = new Set<string>();
  for (const criterion of value.criteria) {
    if (!criterion || typeof criterion !== 'object' || typeof criterion.id !== 'string' ||
        !criterion.id.trim() || ids.has(criterion.id)) throw new Error('Acceptance criterion IDs must be unique nonempty strings.');
    ids.add(criterion.id);
    switch (criterion.kind) {
      case 'artifact':
        validateRelativePath(criterion.path);
        if (criterion.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(criterion.sha256)) {
          throw new Error('Artifact SHA-256 must be 64 lowercase hexadecimal characters.');
        }
        break;
      case 'command':
        if (typeof criterion.command !== 'string' || !criterion.command.trim() || criterion.command.includes('\0') ||
            !Array.isArray(criterion.args) || !criterion.args.every((arg: unknown) => typeof arg === 'string' && !arg.includes('\0')) ||
            (criterion.expectedExitCode !== undefined && (!Number.isSafeInteger(criterion.expectedExitCode) || criterion.expectedExitCode < 0))) {
          throw new Error('Command criteria require a command, string args, and a nonnegative expected exit code.');
        }
        break;
      case 'human':
        if (typeof criterion.description !== 'string' || !criterion.description.trim()) throw new Error('Human criteria require a description.');
        break;
      default: throw new Error('Unknown acceptance criterion kind.');
    }
  }
  if ('allowedEditPaths' in value && value.allowedEditPaths !== undefined) {
    if (!Array.isArray(value.allowedEditPaths)) throw new Error('allowedEditPaths must be an array.');
    for (const path of value.allowedEditPaths) validateRelativePath(path);
  }
}

export async function checkObjectiveContract(
  contract: ObjectiveContract,
  root: string,
  signal: AbortSignal,
  check?: (criterion: Exclude<AcceptanceCriterion, { kind: 'artifact' }>, signal: AbortSignal) => Promise<AcceptanceEvidence>,
): Promise<AcceptanceEvidence[]> {
  validateObjectiveContract(contract);
  const results: AcceptanceEvidence[] = [];
  for (const criterion of contract.criteria) {
    signal.throwIfAborted();
    let result: AcceptanceEvidence;
    if (criterion.kind === 'artifact') {
      try {
        const path = await objectiveFile(root, criterion.path);
        if (!(await lstat(path)).isFile()) throw new Error(`Artifact is not a regular file: ${criterion.path}`);
        const hash = createHash('sha256').update(await readFile(path)).digest('hex');
        result = { id: criterion.id, passed: !criterion.sha256 || criterion.sha256 === hash, evidence: `${criterion.path}: sha256 ${hash}` };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        result = { id: criterion.id, passed: false, evidence: `Missing artifact: ${criterion.path}` };
      }
    } else {
      if (!check) throw new Error(`Acceptance criterion "${criterion.id}" requires an authorized command/human checker.`);
      result = await check(criterion, signal);
    }
    signal.throwIfAborted();
    if (!result || result.id !== criterion.id || typeof result.passed !== 'boolean' ||
        typeof result.evidence !== 'string' || !result.evidence.trim()) throw new Error(`Invalid acceptance evidence for "${criterion.id}".`);
    results.push(result);
  }
  return results;
}
