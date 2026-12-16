import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  collectObjectiveAlternativeEvidence, runObjectiveExperiment, summarizeObjectiveExperiment, validateObjectiveExperiment,
  type ObjectiveExperimentManifest, type ObjectiveExperimentOptions,
} from '../packages/squad-sdk/src/coordinator/objective-experiment.js';
import { snapshotObjectiveWorkspace, type ObjectiveCheckpoint } from '../packages/squad-sdk/src/coordinator/objective-run.js';

let root: string;
let directory: string;
let manifest: ObjectiveExperimentManifest;
let options: ObjectiveExperimentOptions;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lemmings-experiment-'));
  directory = await mkdtemp(join(tmpdir(), 'lemmings-experiment-output-'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(join(root, 'input.txt'), 'identical baseline');
  execFileSync('git', ['add', '--', 'input.txt'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'fixture'], { cwd: root });
  manifest = {
    schema: 'lemmings-experiment/v1', kind: 'arena',
    cases: [{ id: 'parser', objective: 'Implement result', contract: {
      allowedEditPaths: ['result.txt'], criteria: [{ id: 'output', kind: 'artifact', path: 'result.txt' }],
    } }],
    configurations: [
      { id: 'a', approach: 'Use approach A', maxDurationMs: 120_000, maxTokens: 50_000 },
      { id: 'b', approach: 'Use approach B', maxDurationMs: 120_000, maxTokens: 50_000 },
    ],
  };
  options = {
    id: 'comparison', root, directory, signal: new AbortController().signal,
    authorize: vi.fn(async () => {}),
    run: vi.fn(async request => {
      expect(await readFile(join(request.root, 'input.txt'), 'utf8')).toBe('identical baseline');
      const baseline = await snapshotObjectiveWorkspace(request.root);
      await writeFile(join(request.root, 'result.txt'), request.configuration.id);
      const checkpoint: ObjectiveCheckpoint = {
        schema: 'lemmings-objective/v1', id: request.id, objective: request.objective, workingDirectory: request.root,
        status: 'completed', phase: 'verification', revision: 0, nextPeer: 4, assignments: [], knowledge: [],
        baseline, workspace: await snapshotObjectiveWorkspace(request.root), limits: { maxTokens: request.configuration.maxTokens },
        contract: request.contract, usage: {
          inputTokens: 10, outputTokens: 5, totalTokens: 15, estimatedCost: 0.01, unpricedUsageEvents: 0, elapsedMs: 30,
        },
        acceptance: [{ id: 'output', passed: true, evidence: 'result.txt SHA-256 verified' }],
        events: [], answer: 'Verified result',
      };
      return checkpoint;
    }),
    readFailedRun: vi.fn(async () => undefined),
    compare: vi.fn(async results => `Independently compared ${results.length} alternatives; both pass.`),
  };
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

describe('isolated objective experiments', { timeout: 30_000 }, () => {
  it.each([
    { kind: ['arena'] }, { kind: ['lab'] }, { kind: null }, { kind: 1 }, { kind: {} },
  ])('rejects non-string experiment kind $kind before starting work', async ({ kind }) => {
    const malformed = JSON.parse(JSON.stringify({ ...manifest, kind }));
    expect(() => validateObjectiveExperiment(malformed)).toThrow('kind');
    await expect(runObjectiveExperiment(malformed, options)).rejects.toThrow('kind');
    expect(options.authorize).not.toHaveBeenCalled();
    expect(options.run).not.toHaveBeenCalled();
    expect(options.compare).not.toHaveBeenCalled();
  });

  it('requires arena shape while allowing a one-configuration lab matrix', () => {
    const cases = [...manifest.cases, { ...manifest.cases[0]!, id: 'another' }];
    const configurations = [manifest.configurations[0]!];
    expect(() => validateObjectiveExperiment({ ...manifest, configurations })).toThrow('arena');
    expect(() => validateObjectiveExperiment({ ...manifest, cases })).toThrow('arena');
    expect(() => validateObjectiveExperiment({ ...manifest, kind: 'lab', cases, configurations })).not.toThrow();
  });

  it.each(['arena', 'lab'] as const)('repeats %s runs alongside recorded objectives without dirtying committed inputs', async kind => {
    manifest.kind = kind;
    const recordings = join(root, '.squad', 'objectives');
    await mkdir(join(recordings, 'recorded-run'), { recursive: true });
    await writeFile(join(recordings, 'recorded-run', 'checkpoint.json'), '{"status":"completed"}');
    options.directory = join(recordings, 'experiments');
    const first = await runObjectiveExperiment(manifest, options);
    const second = await runObjectiveExperiment(manifest, { ...options, id: 'repeat' });
    expect(first.status).toBe('completed');
    expect(second.status).toBe('completed');
    expect(second.baselineCommit).toBe(first.baselineCommit);
    expect(await readFile(join(recordings, 'recorded-run', 'checkpoint.json'), 'utf8')).toBe('{"status":"completed"}');
    expect(JSON.parse(await readFile(join(options.directory, 'comparison', 'report.json'), 'utf8'))).toEqual(first);
    expect(await readFile(join(first.results[0]!.worktree, 'result.txt'), 'utf8')).toBe('a');
    await expect(readFile(join(second.results[0]!.worktree, '.squad', 'objectives', 'recorded-run', 'checkpoint.json'))).rejects.toThrow();
  });

  it.each(['tracked', 'staged', 'deleted', 'untracked', 'sibling', 'prefix'])(
    'still rejects %s source changes when generated recordings exist', async change => {
      await mkdir(join(root, '.squad', 'objectives'), { recursive: true });
      await writeFile(join(root, '.squad', 'objectives', 'checkpoint.json'), '{}');
      if (change === 'deleted') {
        await rm(join(root, 'input.txt'));
      } else {
        const path = change === 'untracked' ? 'new-source.txt' :
          change === 'sibling' ? join('.squad', 'team.md') :
          change === 'prefix' ? join('.squad', 'objectives-extra') : 'input.txt';
        await writeFile(join(root, path), 'uncommitted source');
        if (change === 'staged') execFileSync('git', ['add', '--', path], { cwd: root });
      }
      await expect(runObjectiveExperiment(manifest, options)).rejects.toThrow('clean committed workspace');
      expect(options.authorize).not.toHaveBeenCalled();
      expect(options.run).not.toHaveBeenCalled();
    },
  );

  it('does not exempt changes to tracked files in the recording directory', async () => {
    const path = join('.squad', 'objectives', 'tracked.txt');
    await mkdir(join(root, '.squad', 'objectives'), { recursive: true });
    await writeFile(join(root, path), 'committed');
    execFileSync('git', ['add', '--', path], { cwd: root });
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '-m', 'tracked recording fixture'], { cwd: root });
    await writeFile(join(root, path), 'uncommitted');
    await expect(runObjectiveExperiment(manifest, options)).rejects.toThrow('clean committed workspace');
    expect(options.authorize).not.toHaveBeenCalled();
  });

  it('runs alternatives from one commit in disjoint worktrees, preserves results and never merges', async () => {
    const before = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
    const report = await runObjectiveExperiment(manifest, options);
    expect(report.status).toBe('completed');
    expect(report.results).toHaveLength(2);
    expect(report.results[0]!.worktree).not.toBe(report.results[1]!.worktree);
    expect(await readFile(join(report.results[0]!.worktree, 'result.txt'), 'utf8')).toBe('a');
    expect(await readFile(join(report.results[1]!.worktree, 'result.txt'), 'utf8')).toBe('b');
    expect(options.authorize).toHaveBeenCalledTimes(2);
    expect(options.compare).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await readFile(join(directory, 'comparison', 'report.json'), 'utf8'))).toEqual(report);
    expect(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' })).toBe(before);
    await expect(readFile(join(root, 'result.txt'))).rejects.toThrow();
    expect(report.summary[0]).toMatchObject({ successRate: 1, tokens: 15, estimatedCost: 0.01 });
    const evidence = await collectObjectiveAlternativeEvidence(report.results);
    expect(evidence[0]!.files).toContainEqual({ path: 'result.txt', state: 'present', content: 'a' });
    expect((await collectObjectiveAlternativeEvidence(report.results, 1))[1]!.files[0]!.omitted).toContain('exceeds');
    await writeFile(join(report.results[0]!.worktree, 'result.txt'), 'changed after verification');
    await expect(collectObjectiveAlternativeEvidence(report.results)).rejects.toThrow('changed after verification');
    await expect(runObjectiveExperiment(manifest, options)).rejects.toThrow();
  });

  it('compares failed alternatives honestly and retains failed usage when available', async () => {
    vi.mocked(options.run).mockRejectedValueOnce(new Error('Rejected implementation'));
    const report = await runObjectiveExperiment(manifest, options);
    expect(report.status).toBe('failed');
    expect(report.results[0]).toMatchObject({ status: 'failed', error: 'Rejected implementation' });
    expect(report.summary[0]).toMatchObject({ successes: 0, tokens: null, estimatedCost: null, missingUsageRuns: 1 });
    expect(report.results[1]!.status).toBe('completed');
    expect(options.compare).toHaveBeenCalledTimes(1);
  });

  it('does not execute after worktree authorization is denied', async () => {
    vi.mocked(options.authorize).mockRejectedValue(new Error('Denied'));
    await expect(runObjectiveExperiment(manifest, options)).rejects.toThrow('Denied');
    expect(options.run).not.toHaveBeenCalled();
    const report = JSON.parse(await readFile(join(directory, 'comparison', 'report.json'), 'utf8'));
    expect(report).toMatchObject({ status: 'failed', error: 'Denied', results: [] });
  });

  it('requires clean committed inputs, budgets and an independent arena comparator', async () => {
    await writeFile(join(root, 'dirty.txt'), 'unsaved');
    await expect(runObjectiveExperiment(manifest, options)).rejects.toThrow('clean committed workspace');
    expect(options.authorize).not.toHaveBeenCalled();
    expect(() => validateObjectiveExperiment({
      ...manifest, configurations: [{ id: 'a', maxDurationMs: 100 }, manifest.configurations[1]],
    })).toThrow('ceiling');
    await expect(runObjectiveExperiment(manifest, { ...options, compare: undefined })).rejects.toThrow('independent');
  });

  it('records a cancelled run without starting another alternative', async () => {
    const controller = new AbortController();
    const original = options.run;
    options.run = vi.fn(async request => {
      const checkpoint = await original(request);
      controller.abort(new Error('Cancelled'));
      return checkpoint;
    });
    await expect(runObjectiveExperiment(manifest, { ...options, signal: controller.signal })).rejects.toThrow('Cancelled');
    expect(options.run).toHaveBeenCalledTimes(1);
    expect(options.compare).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(join(directory, 'comparison', 'report.json'), 'utf8')).status).toBe('failed');
  });

  it('executes a regression matrix without an extra paid comparison', async () => {
    manifest.kind = 'lab';
    manifest.cases.push({ ...manifest.cases[0]!, id: 'another' });
    const report = await runObjectiveExperiment(manifest, options);
    expect(report.results).toHaveLength(4);
    expect(report.summary).toHaveLength(2);
    expect(report.summary[0]).toMatchObject({ runs: 2, successes: 2, tokens: 30, elapsedMs: 60 });
    expect(options.compare).not.toHaveBeenCalled();
  });

  it('does not count missing acceptance evidence or cross-run checkpoints as successes', async () => {
    const original = options.run;
    options.run = vi.fn(async request => ({ ...await original(request), acceptance: [] }));
    const report = await runObjectiveExperiment(manifest, options);
    expect(report.results.every(result => result.status === 'failed')).toBe(true);
    expect(report.summary.every(summary => summary.successRate === 0)).toBe(true);
  });

  it('marks unknown pricing unknown rather than reporting a cheap configuration', async () => {
    const report = await runObjectiveExperiment(manifest, options);
    report.results[0]!.checkpoint!.usage.unpricedUsageEvents = 1;
    expect(summarizeObjectiveExperiment(report.results)[0]).toMatchObject({ estimatedCost: null, unpricedUsageEvents: 1 });
    report.results[0]!.checkpoint!.events = [
      { sequence: 1, timestamp: new Date().toISOString(), type: 'review.completed', data: { accepted: false } },
      { sequence: 2, timestamp: new Date().toISOString(), type: 'review.completed', data: { accepted: true } },
    ];
    expect(summarizeObjectiveExperiment(report.results)[0]).toMatchObject({ reviewRejections: 1, reviewDecisions: 2, reviewRejectionRate: 0.5 });
  });

  it.each([
    { schema: 'future', kind: 'lab' },
    { schema: 'lemmings-experiment/v1', kind: 'arena', cases: [], configurations: [] },
  ])('rejects invalid manifest %j', value => {
    expect(() => validateObjectiveExperiment(value)).toThrow();
  });
});
