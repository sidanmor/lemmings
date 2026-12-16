import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearResolveSquadCache, createObjectiveContractDraft, ObjectiveRunStore, previewObjectiveBundle,
  serializeObjectiveBundle, SWARM_ROSTER_MARKER, type ObjectiveCheckpoint,
} from '@bradygaster/squad-sdk';
import { runObjective } from '../packages/squad-cli/src/cli/commands/objective.js';
import { parseObjectiveToolArgs, runObjectiveTools, writeObjectiveOutput } from '../packages/squad-cli/src/cli/commands/objective-tools.js';

const mocks = vi.hoisted(() => ({
  runtime: {
    signal: new AbortController().signal,
    approve: vi.fn(async (_digest: string, _preview: string) => true),
    authorize: vi.fn(async () => {}),
    execute: vi.fn(async (_objective: string, _options: unknown) => ''),
  },
  entered: vi.fn(),
}));
vi.mock('../packages/squad-cli/src/cli/commands/objective-runtime.js', () => ({
  withObjectiveRuntime: async (_root: string, action: (runtime: typeof mocks.runtime) => Promise<unknown>) => {
    mocks.entered();
    return action(mocks.runtime);
  },
}));

let root: string;
let store: ObjectiveRunStore;
const contract = { allowedEditPaths: ['result.txt'], criteria: [{ id: 'output', kind: 'artifact', path: 'result.txt' }] };
beforeEach(async () => {
  vi.clearAllMocks();
  mocks.runtime.approve.mockResolvedValue(true);
  mocks.runtime.execute.mockResolvedValue(JSON.stringify(contract));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = await mkdtemp(join(tmpdir(), 'lemmings-objective-tools-'));
  execFileSync('git', ['init', '--quiet', root]);
  await mkdir(join(root, '.squad'));
  await writeFile(join(root, '.squad', 'team.md'), SWARM_ROSTER_MARKER);
  store = new ObjectiveRunStore(join(root, '.squad', 'objectives'));
  clearResolveSquadCache();
});
afterEach(async () => {
  vi.restoreAllMocks();
  clearResolveSquadCache();
  await rm(root, { force: true, recursive: true });
});

async function saveCheckpoint() {
  const checkpoint: ObjectiveCheckpoint = {
    schema: 'lemmings-objective/v1', id: 'test', objective: 'Verify result', workingDirectory: root,
    status: 'failed', phase: 'work', revision: 0, nextPeer: 3, assignments: [], knowledge: [],
    baseline: {}, workspace: {}, limits: {}, events: [], error: 'Interrupted',
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2, estimatedCost: 0.01, unpricedUsageEvents: 0, elapsedMs: 1 },
  };
  await store.withRun('test', false, async (_saved, save) => save(checkpoint));
  return checkpoint;
}

describe('objective toolkit CLI', () => {
  it.each([
    ['contract'], ['contract', 'spec.md', '--id', 'x'], ['approve-contract', 'draft.json'],
    ['bundle', '../outside'], ['bundle', 'run', '--redact', ''], ['lab', 'a', 'b'], ['arena', 'a', '--model', 'implicit'],
  ])('refuses invalid or ambiguous tool options %j', args => {
    expect(() => parseObjectiveToolArgs(args)).toThrow();
  });

  it('generates only a bounded read-only proposal and persists a non-executable draft', async () => {
    await writeFile(join(root, 'spec.md'), 'Create result.txt and verify it.');
    await runObjective(['contract', 'spec.md', '--out', 'draft.json'], root);
    expect(mocks.runtime.execute).toHaveBeenCalledWith(expect.stringContaining('Create result.txt'), expect.objectContaining({
      readOnly: true, maxPeers: 2, maxTokens: 50_000, maxDurationMs: 120_000,
    }));
    expect(mocks.runtime.approve).not.toHaveBeenCalled();
    const draft = JSON.parse(await readFile(join(root, 'draft.json'), 'utf8'));
    expect(draft).toMatchObject({ schema: 'lemmings-contract-draft/v1', contract });
    mocks.runtime.execute.mockClear();
    await expect(runObjective(['run', 'Do work', '--contract', 'draft.json'], root)).rejects.toThrow('criteria array');
    expect(mocks.runtime.execute).not.toHaveBeenCalled();
  });

  it('displays the exact contract before approval and refuses overwrite', async () => {
    const draft = createObjectiveContractDraft('Create result', JSON.stringify(contract));
    await writeFile(join(root, 'draft.json'), JSON.stringify(draft));
    await runObjectiveTools(['approve-contract', 'draft.json', '--out', 'approved.json'], root, { root, store });
    expect(mocks.runtime.approve).toHaveBeenCalledWith(expect.stringMatching(/^[a-f0-9]{64}$/), JSON.stringify(draft, null, 2));
    expect(JSON.parse(await readFile(join(root, 'approved.json'), 'utf8'))).toEqual(contract);
    await expect(runObjectiveTools(['approve-contract', 'draft.json', '--out', 'approved.json'], root, { root, store })).rejects.toThrow();
  });

  it('does not save a contract or bundle when approval is declined', async () => {
    mocks.runtime.approve.mockResolvedValue(false);
    await writeFile(join(root, 'draft.json'), JSON.stringify(createObjectiveContractDraft('Create result', JSON.stringify(contract))));
    await expect(runObjectiveTools(['approve-contract', 'draft.json', '--out', 'approved.json'], root, { root, store })).rejects.toThrow('not approved');
    await expect(readFile(join(root, 'approved.json'))).rejects.toThrow();
    await saveCheckpoint();
    await expect(runObjectiveTools(['bundle', 'test', '--out', 'bundle.json'], root, { root, store })).rejects.toThrow('not approved');
    await expect(readFile(join(root, 'bundle.json'))).rejects.toThrow();
  });

  it('previews bundles without starting a runtime and binds export to the preview digest', async () => {
    const checkpoint = await saveCheckpoint();
    await runObjectiveTools(['bundle', 'test'], root, { root, store });
    expect(mocks.entered).not.toHaveBeenCalled();
    const preview = previewObjectiveBundle(checkpoint);
    expect(console.log).toHaveBeenCalledWith(JSON.stringify(preview, null, 2));
    await runObjectiveTools(['bundle', 'test', '--out', 'bundle.json'], root, { root, store });
    expect(mocks.runtime.approve).toHaveBeenCalledWith(preview.digest, JSON.stringify(preview, null, 2));
    expect(await readFile(join(root, 'bundle.json'), 'utf8')).toBe(serializeObjectiveBundle(preview));
    expect(mocks.runtime.execute).not.toHaveBeenCalled();
  });

  it('writes an interactive debugger through the real report command without a model', async () => {
    await saveCheckpoint();
    await runObjective(['report', 'test', '--format', 'html', '--out', 'report.html'], root);
    const html = await readFile(join(root, 'report.html'), 'utf8');
    expect(html.toLowerCase()).toContain('<!doctype html>');
    expect(html).toContain('Verify result');
    expect(mocks.entered).not.toHaveBeenCalled();
  });

  it('requires explicit suite approval before creating worktrees or running models', async () => {
    mocks.runtime.approve.mockResolvedValue(false);
    const manifest = {
      schema: 'lemmings-experiment/v1', kind: 'lab', cases: [{ id: 'case', objective: 'Create result', contract }],
      configurations: [{ id: 'baseline', maxDurationMs: 1000, maxTokens: 1000 }],
    };
    await writeFile(join(root, 'suite.json'), JSON.stringify(manifest));
    await expect(runObjective(['lab', 'suite.json', '--id', 'suite'], root)).rejects.toThrow('not approved');
    expect(mocks.runtime.execute).not.toHaveBeenCalled();
    await expect(readFile(join(store.directory, 'experiments', 'suite', 'report.json'))).rejects.toThrow();
    expect(mocks.runtime.approve.mock.calls[0]?.[1]).toContain('1 explicitly budgeted runs');
  });

  it('leaves existing output files intact', async () => {
    const target = join(root, 'existing.txt');
    await writeFile(target, 'keep');
    await expect(writeObjectiveOutput(target, 'replace')).rejects.toThrow();
    expect(await readFile(target, 'utf8')).toBe('keep');
  });
});
