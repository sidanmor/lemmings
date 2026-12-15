import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSuperAgentSwarm, SWARM_ROSTER_MARKER, clearResolveSquadCache } from '@bradygaster/squad-sdk';
import { parseObjectiveArgs, runObjective } from '../packages/squad-cli/src/cli/commands/objective.js';

const client = vi.hoisted(() => ({ disconnect: vi.fn(async () => []) }));
vi.mock('@bradygaster/squad-sdk/client', () => ({ SquadClient: class { constructor() { return client; } } }));
vi.mock('@bradygaster/squad-sdk', async original => ({
  ...await original<typeof import('@bradygaster/squad-sdk')>(), runSuperAgentSwarm: vi.fn(async () => 'Verified answer'),
}));

let root: string;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = await mkdtemp(join(tmpdir(), 'lemmings-objective-command-'));
  execFileSync('git', ['init', '--quiet', root]);
  await mkdir(join(root, '.squad'));
  await writeFile(join(root, '.squad', 'team.md'), SWARM_ROSTER_MARKER);
  clearResolveSquadCache();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { force: true, recursive: true });
  clearResolveSquadCache();
});

describe('objective CLI', () => {
  it('uses opt-in presets with explicit overrides and no default budget', () => {
    expect(parseObjectiveArgs(['run', 'Find the bug', '--id', 'bug']).limits.maxTokens).toBeUndefined();
    expect(parseObjectiveArgs(['run', 'Find the bug', '--mode', 'quick', '--max-tokens', '123', '--max-cost', '0.5']).limits).toEqual({
      maxPeers: 2, maxDurationMs: 120_000, maxTokens: 123, maxEstimatedCost: 0.5,
    });
    expect(parseObjectiveArgs(['run', 'Implement', '--mode', 'thorough']).limits.maxPeers).toBe(6);
  });

  it.each([
    ['run'], ['resume'], ['report', 'one', 'two'], ['run', 'Goal', '--mode', 'magic'],
    ['run', 'Goal', '--max-cost', 'NaN'], ['run', 'Goal', '--max-tokens', '1.5'],
    ['run', 'Goal', '--max-peers', '33'], ['run', 'Goal', '--max-duration', '2147483648'],
    ['run', 'Goal', '--restart-changed'], ['report', 'one', '--memory', 'entries.json'],
    ['resume', 'one', '--id', 'two'], ['run', 'Goal', '--unknown'],
  ])('rejects invalid arguments %j before any work', args => {
    expect(() => parseObjectiveArgs(args)).toThrow();
  });

  it('passes recording, limits, contracts, memory and a fresh permission handler to the runtime', async () => {
    await writeFile(join(root, 'contract.json'), JSON.stringify({ criteria: [{ id: 'output', kind: 'artifact', path: 'result.txt' }] }));
    await writeFile(join(root, 'memory.json'), '[]');
    await runObjective([
      'run', 'Find the bug', '--id', 'bug', '--mode', 'quick',
      '--contract', 'contract.json', '--memory', 'memory.json',
    ], root);
    expect(runSuperAgentSwarm).toHaveBeenCalledWith('Find the bug', expect.objectContaining({
      maxPeers: 2, maxTokens: 50_000, maxDurationMs: 120_000,
      contract: { criteria: [{ id: 'output', kind: 'artifact', path: 'result.txt' }] },
      memory: { entries: [] }, recording: expect.objectContaining({ id: 'bug', resume: false }),
      sessionConfig: expect.objectContaining({ workingDirectory: root, onPermissionRequest: expect.any(Function) }),
    }));
    expect(client.disconnect).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith('Verified answer');
  });

  it('does not silently fall back from a configured non-local backend', async () => {
    await writeFile(join(root, '.squad', 'config.json'), '{"stateBackend":"orphan"}');
    await expect(runObjective(['run', 'Goal'], root)).rejects.toThrow('local team backend');
    expect(runSuperAgentSwarm).not.toHaveBeenCalled();
  });

  it('refuses malformed configuration rather than using a silent local default', async () => {
    await writeFile(join(root, '.squad', 'config.json'), '{broken');
    await expect(runObjective(['run', 'Goal'], root)).rejects.toThrow();
    expect(runSuperAgentSwarm).not.toHaveBeenCalled();
  });

  it('requires fresh interactive authorization for acceptance commands', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: false });
    vi.mocked(runSuperAgentSwarm).mockImplementationOnce(async (_objective, options) => {
      await options.checkAcceptance!({ id: 'test', kind: 'command', command: process.execPath, args: ['--version'] }, options.signal!);
      return 'Must not succeed';
    });
    try {
      await expect(runObjective(['run', 'Goal'], root)).rejects.toThrow('interactive terminal');
      expect(console.log).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(process.stdin, 'isTTY', descriptor);
      else Reflect.deleteProperty(process.stdin, 'isTTY');
    }
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });
});
