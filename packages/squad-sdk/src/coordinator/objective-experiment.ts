import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath } from 'node:fs/promises';
import { join, parse, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { FSStorageProvider } from '../storage/fs-storage-provider.js';
import { objectiveFile, validateObjectiveContract, type ObjectiveContract } from './objective-contract.js';
import {
  sameObjectiveWorkspace, snapshotObjectiveWorkspace, validateObjectiveCheckpoint, validateObjectiveId, type ObjectiveCheckpoint,
} from './objective-run.js';

const exec = promisify(execFile);

export interface ObjectiveExperimentConfig {
  id: string;
  approach?: string;
  model?: string;
  maxPeers?: number;
  maxDurationMs: number;
  maxTokens?: number;
  maxEstimatedCost?: number;
}

export interface ObjectiveExperimentManifest {
  schema: 'lemmings-experiment/v1';
  kind: 'arena' | 'lab';
  cases: { id: string; objective: string; contract: ObjectiveContract }[];
  configurations: ObjectiveExperimentConfig[];
}

export interface ObjectiveExperimentResult {
  caseId: string;
  configurationId: string;
  runId: string;
  worktree: string;
  status: 'completed' | 'failed';
  checkpoint?: ObjectiveCheckpoint;
  error?: string;
}

export interface ObjectiveExperimentSummary {
  configurationId: string;
  runs: number;
  successes: number;
  successRate: number;
  tokens: number | null;
  estimatedCost: number | null;
  elapsedMs: number | null;
  reviewRejections: number;
  reviewDecisions: number;
  reviewRejectionRate: number | null;
  missingUsageRuns: number;
  unpricedUsageEvents: number;
}

export interface ObjectiveExperimentReport {
  schema: 'lemmings-experiment-report/v1';
  id: string;
  kind: 'arena' | 'lab';
  baselineCommit: string;
  status: 'running' | 'completed' | 'failed';
  manifest: ObjectiveExperimentManifest;
  results: ObjectiveExperimentResult[];
  summary: ObjectiveExperimentSummary[];
  comparison?: string;
  error?: string;
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function validateObjectiveExperiment(value: unknown): asserts value is ObjectiveExperimentManifest {
  if (!object(value) || value.schema !== 'lemmings-experiment/v1' || typeof value.kind !== 'string' || !['arena', 'lab'].includes(value.kind) ||
      !Array.isArray(value.cases) || !value.cases.length || !Array.isArray(value.configurations) || !value.configurations.length ||
      value.cases.length * value.configurations.length > 100) {
    throw new Error('An experiment requires a supported schema, kind and 1-100 case/configuration pairs.');
  }
  if (value.kind === 'arena' && (value.cases.length !== 1 || value.configurations.length < 2)) {
    throw new Error('An arena requires exactly one case and at least two alternatives.');
  }
  const cases = new Set<string>();
  const configurations = new Set<string>();
  for (const item of value.cases) {
    if (!object(item) || typeof item.id !== 'string' || cases.has(item.id) ||
        typeof item.objective !== 'string' || !item.objective.trim()) throw new Error('Invalid or duplicate experiment case.');
    validateObjectiveId(item.id);
    cases.add(item.id);
    validateObjectiveContract(item.contract);
    if (!item.contract.criteria.length) throw new Error('Every experiment case requires measurable acceptance criteria.');
  }
  for (const config of value.configurations) {
    if (!object(config) || typeof config.id !== 'string' || configurations.has(config.id)) throw new Error('Invalid or duplicate configuration.');
    validateObjectiveId(config.id);
    configurations.add(config.id);
    for (const key of ['maxDurationMs', 'maxTokens', 'maxEstimatedCost', 'maxPeers']) {
      const n = config[key];
      if (n !== undefined && (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 ||
          (key !== 'maxEstimatedCost' && !Number.isSafeInteger(n)))) throw new Error(`Invalid experiment ${key}.`);
    }
    if (typeof config.maxDurationMs !== 'number' || config.maxDurationMs > 2_147_483_647 ||
        (config.maxTokens === undefined && config.maxEstimatedCost === undefined)) {
      throw new Error('Each configuration requires a duration and a token or cost ceiling.');
    }
    if (config.maxPeers !== undefined && (Number(config.maxPeers) < 2 || Number(config.maxPeers) > 32)) throw new Error('maxPeers must be 2-32.');
    for (const key of ['approach', 'model']) {
      if (config[key] !== undefined && (typeof config[key] !== 'string' || !String(config[key]).trim())) throw new Error(`Invalid configuration ${key}.`);
    }
  }
}

export function summarizeObjectiveExperiment(results: ObjectiveExperimentResult[]): ObjectiveExperimentSummary[] {
  return [...new Set(results.map(result => result.configurationId))].map(configurationId => {
    const runs = results.filter(result => result.configurationId === configurationId);
    const checkpoints = runs.flatMap(run => run.checkpoint ? [run.checkpoint] : []);
    const missingUsageRuns = runs.length - checkpoints.length;
    const unpricedUsageEvents = checkpoints.reduce((sum, item) => sum + item.usage.unpricedUsageEvents, 0);
    const successes = runs.filter(run => run.status === 'completed').length;
    const reviews = checkpoints.flatMap(item => item.events.filter(event => event.type === 'review.completed'));
    const reviewRejections = reviews.filter(event => event.data.accepted === false).length;
    return {
      configurationId, runs: runs.length, successes, successRate: successes / runs.length,
      tokens: missingUsageRuns ? null : checkpoints.reduce((sum, item) => sum + item.usage.totalTokens, 0),
      estimatedCost: missingUsageRuns || unpricedUsageEvents ? null : checkpoints.reduce((sum, item) => sum + item.usage.estimatedCost, 0),
      elapsedMs: missingUsageRuns ? null : checkpoints.reduce((sum, item) => sum + item.usage.elapsedMs, 0),
      reviewRejections, reviewDecisions: reviews.length, reviewRejectionRate: reviews.length ? reviewRejections / reviews.length : null,
      missingUsageRuns, unpricedUsageEvents,
    };
  });
}

export interface ObjectiveAlternativeEvidence {
  runId: string;
  files: { path: string; state: 'deleted' | 'present'; content?: string; omitted?: string }[];
}

/** Revalidate results and supply bounded actual file contents, not just agents' claims. */
export async function collectObjectiveAlternativeEvidence(
  results: readonly ObjectiveExperimentResult[], maxBytes = 128_000,
): Promise<ObjectiveAlternativeEvidence[]> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Evidence byte limit must be a positive integer.');
  let remaining = maxBytes;
  const evidence: ObjectiveAlternativeEvidence[] = [];
  for (const result of results) {
    const item: ObjectiveAlternativeEvidence = { runId: result.runId, files: [] };
    evidence.push(item);
    if (!result.checkpoint) continue;
    const checkpoint = result.checkpoint;
    const current = await snapshotObjectiveWorkspace(result.worktree);
    if (!sameObjectiveWorkspace(current, checkpoint.workspace)) throw new Error(`Alternative changed after verification: ${result.runId}`);
    for (const path of [...new Set([...Object.keys(checkpoint.baseline), ...Object.keys(current)])].sort()) {
      if (checkpoint.baseline[path] === current[path]) continue;
      if (!(path in current)) { item.files.push({ path, state: 'deleted' }); continue; }
      const file = await objectiveFile(result.worktree, path);
      const stat = await lstat(file);
      if (!stat.isFile()) throw new Error(`Alternative evidence is not a regular file: ${path}`);
      if (stat.size > remaining || stat.size > 32_000) {
        item.files.push({ path, state: 'present', omitted: 'Content exceeds the bounded comparison context; do not claim it was inspected.' });
        continue;
      }
      const content = await readFile(file);
      remaining -= content.length;
      item.files.push(content.includes(0)
        ? { path, state: 'present', omitted: 'Binary artifact; not inspected as text.' }
        : { path, state: 'present', content: content.toString('utf8') });
    }
    if (!sameObjectiveWorkspace(await snapshotObjectiveWorkspace(result.worktree), checkpoint.workspace)) {
      throw new Error(`Alternative changed while gathering evidence: ${result.runId}`);
    }
  }
  return evidence;
}

export interface ObjectiveExperimentOptions {
  id: string;
  root: string;
  directory: string;
  signal: AbortSignal;
  authorize: (command: { command: string; args: string[]; cwd: string }) => Promise<void>;
  run: (request: {
    id: string; root: string; objective: string; contract: ObjectiveContract; configuration: ObjectiveExperimentConfig;
  }) => Promise<ObjectiveCheckpoint>;
  /** Called after a failed run so reported consumption is not silently discarded. */
  readFailedRun: (id: string) => Promise<ObjectiveCheckpoint | undefined>;
  /** Fresh read-only peers; alternatives' authors must not be reused for comparison. */
  compare?: (results: readonly ObjectiveExperimentResult[], signal: AbortSignal) => Promise<string>;
}

/** Explicit, sequential matrix execution. Worktrees are retained for inspection, never merged. */
export async function runObjectiveExperiment(
  manifest: ObjectiveExperimentManifest, options: ObjectiveExperimentOptions,
): Promise<ObjectiveExperimentReport> {
  validateObjectiveExperiment(manifest);
  validateObjectiveId(options.id);
  options.signal.throwIfAborted();
  if (manifest.kind === 'arena' && !options.compare) throw new Error('An arena requires an independent read-only comparison.');
  const plan: ObjectiveExperimentManifest = JSON.parse(JSON.stringify(manifest));
  const root = await realpath(options.root);
  const git = async (args: string[]) => (await exec('git', args, {
    cwd: root, signal: options.signal, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  })).stdout.trim();
  // Recordings are generated local state, but tracked edits anywhere still change the baseline.
  if (await git(['status', '--porcelain', '--untracked-files=no']) ||
      await git(['ls-files', '--others', '--exclude-standard', '-z', '--', ':/', ':(top,exclude,literal).squad/objectives'])) {
    throw new Error('Experiments require a clean committed workspace so all alternatives start from identical inputs.');
  }
  const baselineCommit = await git(['rev-parse', '--verify', 'HEAD']);
  if (!/^[a-f0-9]{40,64}$/.test(baselineCommit)) throw new Error('Git did not return a valid baseline commit.');
  const directory = resolve(options.directory, options.id);
  let current = parse(directory).root;
  for (const part of relative(current, directory).split(/[\\/]/)) {
    current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new Error('Experiment storage cannot traverse a symbolic link or junction.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
      throw error;
    }
  }
  await mkdir(resolve(options.directory), { recursive: true });
  await mkdir(directory); // Exclusive reservation; never overwrite another experiment.
  const report: ObjectiveExperimentReport = {
    schema: 'lemmings-experiment-report/v1', id: options.id, kind: plan.kind, baselineCommit,
    status: 'running', manifest: plan, results: [], summary: [],
  };
  const storage = new FSStorageProvider();
  const save = async () => {
    report.summary = summarizeObjectiveExperiment(report.results);
    await storage.write(join(directory, 'report.json'), JSON.stringify(report, null, 2));
  };
  await save();
  try {
    for (const item of plan.cases) {
      for (const config of plan.configurations) {
        options.signal.throwIfAborted();
        const key = createHash('sha256').update(JSON.stringify([options.id, item.id, config.id])).digest('hex').slice(0, 24);
        const runId = `experiment-${key}`;
        const worktreePath = join(directory, runId);
        const args = ['worktree', 'add', '--detach', worktreePath, baselineCommit];
        await options.authorize({ command: 'git', args, cwd: root });
        options.signal.throwIfAborted();
        await git(args);
        const worktree = await realpath(worktreePath);
        const result: ObjectiveExperimentResult = { caseId: item.id, configurationId: config.id, runId, worktree, status: 'failed' };
        try {
          const checkpoint = await options.run({
            id: runId, root: worktree, objective: item.objective, contract: structuredClone(item.contract), configuration: { ...config },
          });
          validateObjectiveCheckpoint(checkpoint);
          if (checkpoint.id !== runId || checkpoint.workingDirectory !== worktree || checkpoint.objective !== item.objective ||
              JSON.stringify(checkpoint.contract) !== JSON.stringify(item.contract)) {
            throw new Error('Experiment run returned evidence for a different objective or workspace.');
          }
          result.checkpoint = checkpoint;
          if (checkpoint.status !== 'completed' || checkpoint.acceptance?.length !== item.contract.criteria.length ||
              !item.contract.criteria.every(criterion => checkpoint.acceptance?.some(check => check.id === criterion.id && check.passed))) {
            throw new Error('Experiment did not satisfy every acceptance criterion.');
          }
          result.status = 'completed';
        } catch (error) {
          result.error = error instanceof Error ? error.message : String(error);
          if (!result.checkpoint) {
            const failed = await options.readFailedRun(runId);
            if (failed) {
              validateObjectiveCheckpoint(failed);
              if (failed.id !== runId || failed.workingDirectory !== worktree || failed.objective !== item.objective) {
                throw new Error('Failed-run evidence belongs to a different experiment.');
              }
              result.checkpoint = failed;
            }
          }
        }
        report.results.push(result);
        await save();
        options.signal.throwIfAborted();
      }
    }
    if (plan.kind === 'arena') {
      report.comparison = await options.compare!(structuredClone(report.results), options.signal);
      if (!report.comparison.trim()) throw new Error('Independent comparison returned no evidence.');
    }
    options.signal.throwIfAborted();
    report.status = report.results.some(result => result.status === 'failed') ? 'failed' : 'completed';
    if (report.status === 'failed') report.error = 'One or more experiment cases failed; inspect the retained evidence.';
    await save();
    return report;
  } catch (error) {
    report.status = 'failed';
    report.error = error instanceof Error ? error.message : String(error);
    await save();
    throw error;
  }
}
