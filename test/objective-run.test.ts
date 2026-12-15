import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ObjectiveRunStore, formatObjectiveReport, objectiveScopeViolations, sameObjectiveWorkspace,
  snapshotObjectiveWorkspace, validateObjectiveCheckpoint, type ObjectiveCheckpoint,
} from '../packages/squad-sdk/src/coordinator/objective-run.js';
import { checkObjectiveContract, validateObjectiveContract } from '../packages/squad-sdk/src/coordinator/objective-contract.js';

let root: string;
let store: ObjectiveRunStore;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lemmings-objective-test-'));
  execFileSync('git', ['init', '--quiet', root]);
  store = new ObjectiveRunStore(join(root, '.squad', 'objectives'));
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

function checkpoint(): ObjectiveCheckpoint {
  return {
    schema: 'lemmings-objective/v1', id: 'fixture', objective: 'Prove the result', workingDirectory: root,
    status: 'failed', phase: 'work', revision: 0, nextPeer: 3, assignments: [], knowledge: [],
    baseline: {}, workspace: {}, limits: {},
    usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3, estimatedCost: 0.1, elapsedMs: 1, unpricedUsageEvents: 0 },
    events: [{ sequence: 1, timestamp: new Date().toISOString(), type: 'objective.failed', data: { error: 'Interrupted' } }],
  };
}

describe('objective run storage', () => {
  it('atomically records a failure, releases ownership, resumes, and exports evidence', async () => {
    await expect(store.withRun('fixture', false, async (_saved, save) => {
      await save(checkpoint());
      throw new Error('Interrupted');
    })).rejects.toThrow('Interrupted');
    await store.withRun('fixture', true, async (saved, save) => {
      expect(saved?.usage.totalTokens).toBe(3);
      await save({ ...saved!, status: 'completed', answer: 'Verified result', acceptance: [{ id: 'test', passed: true, evidence: 'Exit 0' }] });
    });
    const report = formatObjectiveReport(await store.read('fixture'));
    expect(report).toContain('Verified result');
    expect(report).toContain('test: passed - Exit 0');
    expect(report).toContain('not billing');
    const raw = JSON.parse(await readFile(join(store.directory, 'fixture.json'), 'utf8'));
    expect(raw.owner).toBeUndefined();
    await expect(store.withRun('fixture', true, async () => {})).rejects.toThrow('already completed');
    await expect(store.withRun('fixture', false, async () => {})).rejects.toThrow('already exists');
  });

  it('does not let concurrent runners steal ownership', async () => {
    let release!: () => void;
    let entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; });
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const first = store.withRun('fixture', false, async (_saved, save) => {
      await save(checkpoint());
      entered();
      await waiting;
    });
    await ready;
    try {
      await expect(new ObjectiveRunStore(store.directory).withRun('fixture', true, async () => {})).rejects.toThrow('already running');
    } finally { release(); await first; }
  });

  it('recovers a durable checkpoint after its owning process exits without cleanup', async () => {
    const moduleUrl = pathToFileURL(resolve('packages/squad-sdk/dist/coordinator/objective-run.js')).href;
    execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { ObjectiveRunStore } from ${JSON.stringify(moduleUrl)};
      const store = new ObjectiveRunStore(process.argv[1]);
      await store.withRun('fixture', false, async (_saved, save) => {
        await save(JSON.parse(process.argv[2]));
        process.exit(0);
      });
    `, store.directory, JSON.stringify(checkpoint())], { stdio: 'pipe' });
    expect(JSON.parse(await readFile(join(store.directory, 'fixture.json'), 'utf8')).owner).toBeTruthy();
    await store.withRun('fixture', true, async saved => {
      expect(saved?.objective).toBe('Prove the result');
    });
    expect(JSON.parse(await readFile(join(store.directory, 'fixture.json'), 'utf8')).owner).toBeUndefined();
  });

  it('removes an empty reservation after validation fails before the first checkpoint', async () => {
    await expect(store.withRun('fixture', false, async () => { throw new Error('Bad options'); })).rejects.toThrow('Bad options');
    await expect(store.withRun('fixture', false, async () => 'retry')).resolves.toBe('retry');
  });

  it.each(['../outside', 'CON', 'nul', 'invalid.name', 'a/b'])('rejects unsafe IDs %s', async id => {
    await expect(store.read(id)).rejects.toThrow('Objective ID');
  });

  it('rejects malformed schemas and broken dependencies rather than silently starting over', async () => {
    expect(() => validateObjectiveCheckpoint({ ...checkpoint(), schema: 'future/v2' })).toThrow('unsupported');
    expect(() => validateObjectiveCheckpoint({
      ...checkpoint(), assignments: [{ id: 1, text: 'Task', state: 'done', result: 'Evidence', independentOf: 12 }],
    })).toThrow('dependency');
    await mkdir(store.directory, { recursive: true });
    await writeFile(join(store.directory, 'fixture.json'), '{broken');
    await expect(store.read('fixture')).rejects.toThrow();
  });

  it('refuses symlinked storage directories without touching the target', async () => {
    const outside = join(root, 'outside');
    await mkdir(outside);
    await mkdir(join(root, '.squad'));
    await symlink(outside, store.directory, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(store.withRun('fixture', false, async () => {})).rejects.toThrow('symbolic link');
    await expect(readFile(join(outside, 'fixture.json'))).rejects.toThrow();
  });
});

describe('workspace revalidation and acceptance', () => {
  it('captures added, modified and deleted files but excludes its own recorder', async () => {
    await writeFile(join(root, 'before.txt'), 'before');
    execFileSync('git', ['add', '--', 'before.txt'], { cwd: root });
    const before = await snapshotObjectiveWorkspace(root, store.directory);
    await rm(join(root, 'before.txt'));
    await writeFile(join(root, 'new.txt'), 'new');
    await mkdir(store.directory, { recursive: true });
    await writeFile(join(store.directory, 'ignored-record.json'), '{}');
    const after = await snapshotObjectiveWorkspace(root, store.directory);
    expect(Object.keys(after)).toEqual(['new.txt']);
    expect(sameObjectiveWorkspace(before, after)).toBe(false);
    expect(objectiveScopeViolations(before, after, ['new.txt'])).toEqual(['before.txt']);
    expect(objectiveScopeViolations(before, after, ['before.txt', 'new.txt'])).toEqual([]);
    expect(objectiveScopeViolations({}, { 'src/file.ts': 'changed', 'src-evil/file.ts': 'changed' }, ['src/'])).toEqual(['src-evil/file.ts']);
  });

  it('checks artifact bytes, command results, human evidence and missing artifacts', async () => {
    await writeFile(join(root, 'result.txt'), 'verified');
    const hash = createHash('sha256').update('verified').digest('hex');
    const check = vi.fn(async criterion => ({ id: criterion.id, passed: true, evidence: criterion.kind === 'human' ? 'Human approved this run' : 'node test exited 0' }));
    const results = await checkObjectiveContract({ criteria: [
      { id: 'artifact', kind: 'artifact', path: 'result.txt', sha256: hash },
      { id: 'command', kind: 'command', command: 'node', args: ['test.js'] },
      { id: 'human', kind: 'human', description: 'Approve release' },
      { id: 'missing', kind: 'artifact', path: 'missing.txt' },
    ] }, root, new AbortController().signal, check);
    expect(results.map(result => result.passed)).toEqual([true, true, true, false]);
    expect(check).toHaveBeenCalledTimes(2);
    await expect(checkObjectiveContract({ criteria: [{ id: 'gate', kind: 'human', description: 'Approve' }] }, root, new AbortController().signal)).rejects.toThrow('authorized');
  });

  it.each([
    { criteria: [{ id: 'a', kind: 'artifact', path: '../escape' }] },
    { criteria: [{ id: 'a', kind: 'artifact', path: 'C:\\escape' }] },
    { criteria: [{ id: 'a', kind: 'command', command: '', args: [] }] },
    { criteria: [{ id: 'a', kind: 'human', description: 'Yes' }, { id: 'a', kind: 'human', description: 'No' }] },
    { criteria: [], allowedEditPaths: ['/absolute'] },
  ])('rejects malformed acceptance contracts', contract => {
    expect(() => validateObjectiveContract(contract)).toThrow();
  });

  it('rejects fabricated callback evidence and honors cancellation', async () => {
    const contract = { criteria: [{ id: 'test', kind: 'command' as const, command: 'node', args: [] }] };
    await expect(checkObjectiveContract(contract, root, new AbortController().signal, async () => ({ id: 'wrong', passed: true, evidence: 'invented' }))).rejects.toThrow('Invalid acceptance evidence');
    const controller = new AbortController();
    controller.abort(new Error('Stopped'));
    await expect(checkObjectiveContract(contract, root, controller.signal)).rejects.toThrow('Stopped');
  });
});
