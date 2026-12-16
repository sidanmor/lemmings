import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { initSquad } from '../packages/squad-sdk/src/config/init.js';
import { buildCoordinatorInstructions } from '../packages/squad-sdk/src/client/adapters/coordinator.js';
import type { SquadSessionConfig } from '../packages/squad-sdk/src/client/index.js';
import type { SquadSessionEventHandler } from '../packages/squad-sdk/src/adapter/types.js';
import { isSwarmRoster, runSuperAgentSwarm, SUPER_AGENT_CHARTER, SWARM_ROSTER_MARKER } from '../packages/squad-sdk/src/coordinator/swarm.js';
import { ObjectiveRunStore, type ObjectiveCheckpoint } from '../packages/squad-sdk/src/coordinator/objective-run.js';

interface Turn {
  peer: string;
  objective: string;
  phase: 'work' | 'synthesis' | 'verification';
  details: string;
  memory?: { trust: string; entries: { id: string }[] };
  readOnlyFiles?: string[];
  board: {
    assignments: { text: string; owner: string; state: string; result?: string }[];
    knowledge: { from: string; text: string }[];
    inbox: { from: string; text: string }[];
  };
}
type Board = (args: Record<string, unknown>) => Promise<string>;
const accept = JSON.stringify({ verdict: 'accept', evidence: 'Checked the output against the fixture.' });

function harness(
  respond: (turn: Turn, board: Board, readInput: (path: string) => Promise<{ path: string; content: string; sha256: string }>) => Promise<string> | string,
  abort = vi.fn(async () => {}),
) {
  const configs: SquadSessionConfig[] = [];
  const turns: Turn[] = [];
  const usageHandlers = new Map<string, Set<SquadSessionEventHandler>>();
  let live = 0;
  let peak = 0;
  const close = vi.fn(async () => { live--; });
  const client = {
    async createSession(config: SquadSessionConfig = {}) {
      configs.push(config);
      peak = Math.max(peak, ++live);
      const sessionId = `session-${configs.length}`;
      const tool = config.tools!.find(tool => tool.name === 'swarm_board')!;
      const handlers = new Set<SquadSessionEventHandler>();
      return {
        sessionId, close, abort,
        on: vi.fn((type: string, handler: SquadSessionEventHandler) => { if (type === 'usage') handlers.add(handler); }),
        off: vi.fn((type: string, handler: SquadSessionEventHandler) => { if (type === 'usage') handlers.delete(handler); }),
        sendMessage: vi.fn(),
        async sendAndWait({ prompt }: { prompt: string }) {
          const turn: Turn = JSON.parse(prompt.slice(prompt.indexOf('\n\n') + 2));
          turns.push(turn);
          usageHandlers.set(turn.peer, handlers);
          const content = await respond(turn, async args => String(await tool.handler(args, {
            sessionId, toolCallId: 'invocation', toolName: tool.name, arguments: args,
          })), async path => {
            const input = config.tools!.find(tool => tool.name === 'swarm_read_input')!;
            return JSON.parse(String(await input.handler({ path }, {
              sessionId, toolCallId: 'read-input', toolName: input.name, arguments: { path },
            })));
          });
          return { data: { content } };
        },
      };
    },
  };
  const emitUsage = (peer: string, data: Record<string, unknown>) => {
    for (const handler of usageHandlers.get(peer) ?? []) handler({ type: 'usage', ...data });
  };
  return { client, configs, turns, close, abort, emitUsage, peak: () => peak };
}

describe('Super Agent Swarm', () => {
  describe('recorded objectives', () => {
    let root: string;
    let store: ObjectiveRunStore;
    beforeEach(() => {
      root = mkdtempSync(join(process.cwd(), '.lemmings-recorded-swarm-'));
      execFileSync('git', ['init', '--quiet', root]);
      store = new ObjectiveRunStore(join(root, '.squad', 'objectives'));
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('records assignments, evidence, changes, review and usage in one ordered report', async () => {
      const onEvent = vi.fn();
      const h = harness(async (turn, board) => {
        h.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        if (turn.phase === 'verification') return accept;
        if (turn.phase === 'synthesis') return 'Verified objective';
        if (turn.details.startsWith('Advance')) {
          writeFileSync(join(root, 'result.txt'), 'Result');
          await board({ action: 'publish', text: 'result.txt contains Result' });
        }
        return 'Work evidence';
      });
      await expect(runSuperAgentSwarm('Create result', {
        client: h.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'run' }, onEvent,
        contract: { allowedEditPaths: ['result.txt'], criteria: [{ id: 'output', kind: 'artifact', path: 'result.txt' }] },
      })).resolves.toBe('Verified objective');
      const checkpoint = await store.read('run');
      expect(checkpoint.status).toBe('completed');
      expect(checkpoint.usage.totalTokens).toBe(12);
      expect(checkpoint.events.map(e => e.type)).toEqual(expect.arrayContaining([
        'assignment.completed', 'evidence.published', 'workspace.changed', 'review.completed', 'acceptance.checked', 'objective.completed',
      ]));
      expect(checkpoint.events.map(e => e.sequence)).toEqual(checkpoint.events.map((_, i) => i + 1));
      expect(checkpoint.acceptance?.[0]?.passed).toBe(true);
      expect(onEvent).toHaveBeenCalledTimes(checkpoint.events.length);
    });

    it('resumes completed work in fresh peers and performs independent review again', async () => {
      const first = harness(turn => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        return 'Completed evidence';
      });
      const options = { sessionConfig: { workingDirectory: root }, recording: { store, id: 'resume' } };
      await expect(runSuperAgentSwarm('Investigate', { ...options, client: first.client })).rejects.toThrow('Disconnected');
      const prior = await store.read('resume');
      expect(prior.assignments.every(a => a.state === 'done')).toBe(true);
      const permission = vi.fn(() => ({ kind: 'approve-once' as const }));
      const next = harness(async turn => {
        expect(turn.phase).not.toBe('work');
        expect(first.turns.map(t => t.peer)).not.toContain(turn.peer);
        if (turn.phase === 'verification') {
          await next.configs.at(-1)!.onPermissionRequest!({ kind: 'read', path: 'fixture' }, { sessionId: 'fresh' });
          return accept;
        }
        return 'Resumed answer';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: next.client, sessionConfig: { workingDirectory: root, onPermissionRequest: permission },
        recording: { store, id: 'resume', resume: true },
      })).resolves.toBe('Resumed answer');
      expect(permission).toHaveBeenCalledTimes(1);
      expect((await store.read('resume')).events.some(e => e.type === 'objective.resumed')).toBe(true);
    });

    it('recovers mandatory corrective work and revision lockouts from its start boundary', async () => {
      let crashCheckpoint: ObjectiveCheckpoint | undefined;
      const first = harness(async turn => {
        if (turn.phase === 'verification') return JSON.stringify({ verdict: 'revise', evidence: 'Missing required artifact' });
        if (turn.details?.startsWith('Replan')) {
          crashCheckpoint = await store.read('rejection');
          throw new Error('Crash at corrective work');
        }
        return 'Original evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, maxPeers: 2,
        recording: { store, id: 'rejection' },
      })).rejects.toThrow('Crash at corrective work');
      expect(crashCheckpoint).toMatchObject({ revision: 1 });
      expect(crashCheckpoint!.events).toContainEqual(expect.objectContaining({
        type: 'review.completed', data: expect.objectContaining({ accepted: false, evidence: 'Missing required artifact' }),
      }));
      expect(crashCheckpoint!.assignments.at(-1)).toMatchObject({
        state: 'queued', text: expect.stringContaining('Missing required artifact'),
      });
      // Discard graceful-shutdown writes: a killed process only leaves this boundary snapshot.
      await store.withRun('rejection', true, async (_saved, save) => save(crashCheckpoint!));
      const next = harness(turn => {
        expect(first.turns.filter(t => !t.details?.startsWith('Replan')).map(t => t.peer)).not.toContain(turn.peer);
        if (turn.phase === 'work') expect(turn.details).toContain('Missing required artifact');
        return turn.phase === 'verification' ? accept : 'Corrected evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, maxPeers: 2,
        recording: { store, id: 'rejection', resume: true },
      })).resolves.toBe('Corrected evidence');
      expect(next.turns[0]!.phase).toBe('work');
      expect((await store.read('rejection')).revision).toBe(1);
    });

    it.each([
      { boundary: 'verification', limit: 'tokens' },
      { boundary: 'verification', limit: 'cost' },
      { boundary: 'cleanup', limit: 'tokens' },
      { boundary: 'cleanup', limit: 'cost' },
    ])('charges completed turns after a crash at $boundary against cumulative $limit', async ({ boundary, limit }) => {
      let crashCheckpoint: ObjectiveCheckpoint | undefined;
      const limits = limit === 'tokens' ? { maxTokens: 50 } : { maxEstimatedCost: 5 };
      const first = harness(async turn => {
        if (turn.phase === 'verification' && boundary === 'verification') {
          crashCheckpoint = await store.read('usage-crash');
          throw new Error('Crash before verification');
        }
        first.emitUsage(turn.peer, { inputTokens: 6, outputTokens: 4, estimatedCost: 1 });
        return turn.phase === 'verification' ? accept : 'Evidence';
      });
      if (boundary === 'cleanup') first.close.mockImplementation(async () => {
        crashCheckpoint ??= await store.read('usage-crash');
        throw new Error('Crash during cleanup');
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, ...limits,
        recording: { store, id: 'usage-crash' },
      })).rejects.toThrow(boundary === 'verification' ? 'Crash before verification' : 'clean up');
      const completedTurns = boundary === 'verification' ? 3 : 4;
      expect(crashCheckpoint!.usage).toMatchObject({ totalTokens: completedTurns * 10, estimatedCost: completedTurns });
      await store.withRun('usage-crash', true, async (_saved, save) => save(crashCheckpoint!));
      const next = harness(turn => {
        next.emitUsage(turn.peer, { inputTokens: 6, outputTokens: 4, estimatedCost: 1 });
        return turn.phase === 'verification' ? accept : 'Answer';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, ...limits,
        recording: { store, id: 'usage-crash', resume: true },
      })).rejects.toThrow(`${limit === 'tokens' ? 'token' : 'cost'} budget exhausted`);
      const final = await store.read('usage-crash');
      expect(final.status).toBe('failed');
      expect(final.usage.totalTokens).toBe(completedTurns * 10 + next.turns.length * 10);
      expect(final.usage.estimatedCost).toBe(completedTurns + next.turns.length);
    });

    it('rejects external workspace changes unless explicitly discarding reusable work', async () => {
      const first = harness(turn => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        return 'Old evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'changed' },
      })).rejects.toThrow('Disconnected');
      writeFileSync(join(root, 'external.txt'), 'Changed externally');
      const next = harness(turn => turn.phase === 'verification' ? accept : 'Fresh evidence');
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'changed', resume: true },
      })).rejects.toThrow('Workspace changed');
      expect(next.configs).toHaveLength(0);
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'changed', resume: true, restartChanged: true },
      })).resolves.toBe('Fresh evidence');
      expect(next.turns.filter(t => t.phase === 'work')).toHaveLength(2);
    });

    it('never publishes success when a measurable criterion or scope fails', async () => {
      for (const scope of [false, true]) {
        const h = harness(turn => {
          if (scope && turn.phase === 'work') writeFileSync(join(root, 'outside.txt'), 'Unexpected');
          return turn.phase === 'verification' ? accept : 'Claimed success';
        });
        const id = scope ? 'scope' : 'criteria';
        await expect(runSuperAgentSwarm('Create result', {
          client: h.client, sessionConfig: { workingDirectory: root }, recording: { store, id },
          contract: scope ? { allowedEditPaths: ['result.txt'], criteria: [] }
            : { criteria: [{ id: 'output', kind: 'artifact', path: 'missing.txt' }] },
        })).rejects.toThrow(scope ? 'outside its allowed scope' : 'Acceptance criteria failed');
        const checkpoint = await store.read(id);
        expect(checkpoint.status).toBe('failed');
        expect(checkpoint.answer).toBeUndefined();
      }
    });

    it('recovers only recorded board-only evidence, repeating synthesis, independent review and human approval', async () => {
      const checkAcceptance = vi.fn(async () => {
        if (checkAcceptance.mock.calls.length === 1) throw new Error('Approval disconnected');
        return { id: 'human', passed: true, evidence: 'Fresh human approval' };
      });
      const sessionConfig = { workingDirectory: root, availableTools: ['swarm_board'] };
      const contract = { criteria: [{ id: 'human', kind: 'human' as const, description: 'Approve this run' }] };
      const first = harness(turn => turn.phase === 'verification' ? accept : 'Evidence');
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig, contract, checkAcceptance,
        recording: { store, id: 'recover-exact' },
      })).rejects.toThrow('Approval disconnected');
      const next = harness(turn => {
        expect(turn.phase).not.toBe('work');
        expect(first.turns.map(prior => prior.peer)).not.toContain(turn.peer);
        return turn.phase === 'verification' ? accept : 'Recovered answer';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig, contract, checkAcceptance,
        recording: { store, id: 'recover-exact', resume: true, recoverChanged: true },
      })).resolves.toBe('Recovered answer');
      const saved = await store.read('recover-exact');
      expect(saved.events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
        changedFiles: [], retained: [{ id: 1, coverage: 'exact-whole-workspace' }, { id: 2, coverage: 'exact-whole-workspace' }],
        invalidated: [],
      });
      expect(checkAcceptance).toHaveBeenCalledTimes(2);
      expect(saved.events.filter(event => event.type === 'review.completed')).toHaveLength(2);
      expect(next.turns.map(turn => turn.phase)).toEqual(['synthesis', 'verification']);
    });

    it.each(['changed', 'added', 'deleted'] as const)(
      'recovers %s files with fresh work, the original baseline and cumulative ceilings', async change => {
        writeFileSync(join(root, 'input.txt'), 'Original');
        execFileSync('git', ['add', '--', 'input.txt'], { cwd: root });
        const sessionConfig = { workingDirectory: root, availableTools: ['swarm_board'] };
        const first = harness(turn => {
          first.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
          if (turn.phase === 'synthesis') throw new Error('Disconnected');
          return 'Old evidence';
        });
        await expect(runSuperAgentSwarm('Investigate', {
          client: first.client, sessionConfig, maxTokens: 100, recording: { store, id: 'recover-files' },
        })).rejects.toThrow('Disconnected');
        const prior = await store.read('recover-files');
        if (change === 'deleted') rmSync(join(root, 'input.txt'));
        else writeFileSync(join(root, change === 'added' ? 'added.txt' : 'input.txt'), 'External change');
        const next = harness(turn => {
          next.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
          expect(first.turns.map(prior => prior.peer)).not.toContain(turn.peer);
          expect(turn.board.assignments.some(item => item.result === 'Old evidence')).toBe(false);
          expect(turn.board.knowledge).toEqual([]);
          return turn.phase === 'verification' ? accept : 'Fresh evidence';
        });
        await runSuperAgentSwarm('Investigate', {
          client: next.client, sessionConfig, maxTokens: 1_000,
          recording: { store, id: 'recover-files', resume: true, recoverChanged: true },
        });
        const saved = await store.read('recover-files');
        expect(saved.baseline).toEqual(prior.baseline);
        expect(saved.limits.maxTokens).toBe(100);
        expect(saved.usage.totalTokens).toBe(prior.usage.totalTokens + 12);
        expect(next.turns.filter(turn => turn.phase === 'work')).toHaveLength(2);
        expect(saved.events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
          changedFiles: [change === 'added' ? 'added.txt' : 'input.txt'], retained: [],
          invalidated: [{ id: 1 }, { id: 2 }],
        });
      },
    );

    it('does not trust peer file declarations or unrestricted tool side effects even with unchanged files', async () => {
      const first = harness(turn => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        return 'Complete dependencies: input.txt only. No side effects.';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'unknown-inputs' },
      })).rejects.toThrow('Disconnected');
      const next = harness(turn => turn.phase === 'verification' ? accept : 'Fresh evidence');
      await runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root },
        recording: { store, id: 'unknown-inputs', resume: true, recoverChanged: true },
      });
      expect(next.turns.filter(turn => turn.phase === 'work')).toHaveLength(2);
      expect((await store.read('unknown-inputs')).events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
        retained: [], invalidated: [
          { id: 1, reasons: ['Tool/external input and side-effect coverage is unknown.'] },
          { id: 2, reasons: ['Tool/external input and side-effect coverage is unknown.'] },
        ],
      });
    });

    it('rejects conflicting recovery modes before reserving an objective or creating sessions', async () => {
      const h = harness(() => 'Unused');
      await expect(runSuperAgentSwarm('Investigate', {
        client: h.client, sessionConfig: { workingDirectory: root },
        recording: { store, id: 'conflict', recoverChanged: true, restartChanged: true },
      })).rejects.toThrow('mutually exclusive');
      expect(h.configs).toHaveLength(0);
      await expect(store.read('conflict')).rejects.toThrow('No checkpoint');
    });

    it.each([false, true])('selectively reuses restricted b.txt reads after a.txt changes (ignored: %s)', async ignored => {
      if (ignored) writeFileSync(join(root, '.gitignore'), 'a.txt\nb.txt\n');
      writeFileSync(join(root, 'a.txt'), 'Original A');
      writeFileSync(join(root, 'b.txt'), 'Stable B');
      let completedReads = 0;
      let release!: () => void;
      const bothRead = new Promise<void>(resolve => { release = resolve; });
      const first = harness(async (turn, _board, readInput) => {
        expect(turn.readOnlyFiles).toEqual(['a.txt', 'b.txt']);
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        const path = turn.details.startsWith('Advance') ? 'a.txt' : 'b.txt';
        const input = await readInput(path);
        if (++completedReads === 2) release();
        await bothRead;
        return `${path}: ${input.content}`;
      });
      const sessionConfig = {
        workingDirectory: root, availableTools: ['shell'],
        tools: [{ name: 'dangerous', description: 'Not available', parameters: { type: 'object' }, handler: vi.fn() }],
      };
      await expect(runSuperAgentSwarm('Investigate A and B', {
        client: first.client, sessionConfig, readOnlyFiles: ['b.txt', 'a.txt'], recording: { store, id: 'selective' },
      })).rejects.toThrow('Disconnected');
      const prior = await store.read('selective');
      expect(prior.assignments.map(item => item.recovery?.workspace)).toEqual([
        { 'a.txt': createHash('sha256').update('Original A').digest('hex') },
        { 'b.txt': createHash('sha256').update('Stable B').digest('hex') },
      ]);
      for (const config of first.configs) {
        expect(config.availableTools).toEqual(['swarm_board', 'swarm_read_input']);
        expect(config.tools!.map(tool => tool.name)).toEqual(['swarm_board', 'swarm_read_input']);
      }
      writeFileSync(join(root, 'a.txt'), 'Changed A');
      const next = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'work') {
          expect(turn.details).toContain('Advance');
          expect(turn.board.assignments.find(item => item.result === 'b.txt: Stable B')?.state).toBe('done');
          return `a.txt: ${(await readInput('a.txt')).content}`;
        }
        return turn.phase === 'verification' ? accept : 'Verified new A and retained B';
      });
      await expect(runSuperAgentSwarm('Investigate A and B', {
        client: next.client, sessionConfig, readOnlyFiles: ['a.txt', 'b.txt'],
        recording: { store, id: 'selective', resume: true, recoverChanged: true },
      })).resolves.toBe('Verified new A and retained B');
      expect(next.turns.map(turn => turn.phase)).toEqual(['work', 'synthesis', 'verification']);
      expect((await store.read('selective')).events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
        changedFiles: ignored ? [] : ['a.txt'], retained: [{ id: 2, coverage: 'verified-file-reads' }],
        invalidated: [{ id: 1, reasons: ['Verified file inputs changed or are unavailable.'] }],
      });
    });

    it.each([false, true])('refuses stale retained input evidence changed during resumed work (ignored: %s)', async ignored => {
      if (ignored) writeFileSync(join(root, '.gitignore'), 'a.txt\nb.txt\n');
      writeFileSync(join(root, 'a.txt'), 'Original A');
      writeFileSync(join(root, 'b.txt'), 'Original B');
      let completedReads = 0;
      let release!: () => void;
      const bothRead = new Promise<void>(resolve => { release = resolve; });
      const first = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        const path = turn.details.startsWith('Advance') ? 'a.txt' : 'b.txt';
        const input = await readInput(path);
        if (++completedReads === 2) release();
        await bothRead;
        return `${path}: ${input.content}`;
      });
      const options = { sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt', 'b.txt'] };
      await expect(runSuperAgentSwarm('Investigate A and B', {
        ...options, client: first.client, recording: { store, id: 'stale-retained' },
      })).rejects.toThrow('Disconnected');
      writeFileSync(join(root, 'a.txt'), 'Changed A');
      const next = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'work') {
          expect(turn.details).toContain('Advance');
          expect(turn.board.assignments[1]!.result).toBe('b.txt: Original B');
          await readInput('a.txt');
          writeFileSync(join(root, 'b.txt'), 'Changed during resumed A');
        }
        return turn.phase === 'verification' ? accept : 'Stale evidence';
      });
      await expect(runSuperAgentSwarm('Investigate A and B', {
        ...options, client: next.client,
        recording: { store, id: 'stale-retained', resume: true, recoverChanged: true },
      })).rejects.toThrow('Restricted input changed');
      expect(next.turns.map(turn => turn.phase)).toEqual(['work']);
      const checkpoint = await store.read('stale-retained');
      expect(checkpoint.status).toBe('failed');
      expect(checkpoint.events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
        retained: [{ id: 2, coverage: 'verified-file-reads' }], invalidated: [{ id: 1 }],
      });
      expect(checkpoint.events.some(event => event.type === 'objective.completed')).toBe(false);
    });

    it.each(['synthesis', 'verification', 'acceptance', 'cleanup', 'recording'] as const)(
      'does not record success when completed input evidence changes during %s', async boundary => {
        writeFileSync(join(root, 'a.txt'), 'Original');
        const changeInput = () => writeFileSync(join(root, 'a.txt'), `Changed during ${boundary}`);
        const h = harness(async (turn, _board, readInput) => {
          if (turn.phase === 'work') await readInput('a.txt');
          if (turn.phase === boundary) changeInput();
          return turn.phase === 'verification' ? accept : 'Evidence';
        });
        if (boundary === 'cleanup') h.close.mockImplementationOnce(async () => { changeInput(); });
        await expect(runSuperAgentSwarm('Investigate', {
          client: h.client, sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt'],
          recording: { store, id: 'stale-completion' },
          onEvent: event => { if (boundary === 'recording' && event.type === 'objective.completed') changeInput(); },
          contract: { criteria: [{ id: 'authorized-check', kind: 'command', command: 'check', args: [] }] },
          checkAcceptance: async () => {
            if (boundary === 'acceptance') changeInput();
            return { id: 'authorized-check', passed: true, evidence: 'Caller-owned check passed' };
          },
        })).rejects.toThrow('Restricted input changed');
        const checkpoint = await store.read('stale-completion');
        expect(checkpoint.status).toBe('failed');
        expect(checkpoint.answer).toBeUndefined();
        expect(checkpoint.events.findLast(event => event.type === 'objective.failed')?.data.error)
          .toContain('Restricted input changed');
      },
    );

    it('refuses stale completed input evidence without a recorder', async () => {
      writeFileSync(join(root, 'a.txt'), 'Original');
      const h = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'work') await readInput('a.txt');
        if (turn.phase === 'verification') writeFileSync(join(root, 'a.txt'), 'Changed during review');
        return turn.phase === 'verification' ? accept : 'Evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: h.client, sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt'],
      })).rejects.toThrow('Restricted input changed');
    });

    it.each([false, true])('discards all restricted work on explicit restart after an input changes (ignored: %s)', async ignored => {
      if (ignored) writeFileSync(join(root, '.gitignore'), 'a.txt\nb.txt\n');
      writeFileSync(join(root, 'a.txt'), 'Original A');
      writeFileSync(join(root, 'b.txt'), 'Stable B');
      let completedReads = 0;
      let release!: () => void;
      const bothRead = new Promise<void>(resolve => { release = resolve; });
      const first = harness(async (turn, _board, readInput) => {
        first.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        const path = turn.details.startsWith('Advance') ? 'a.txt' : 'b.txt';
        const input = await readInput(path);
        if (++completedReads === 2) release();
        await bothRead;
        return `Old ${path}: ${input.content}`;
      });
      const options = { sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt', 'b.txt'] };
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: first.client, maxTokens: 100, recording: { store, id: 'restricted-restart' },
      })).rejects.toThrow('Disconnected');
      const prior = await store.read('restricted-restart');
      expect(prior.assignments.every(item => item.state === 'done')).toBe(true);
      await store.withRun('restricted-restart', true, async (saved, save) => {
        saved!.knowledge.push({ from: 'super-1', text: 'Old published knowledge' });
        await save(saved!);
      });
      writeFileSync(join(root, 'a.txt'), 'Changed A');
      const next = harness(turn => {
        next.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        expect(first.turns.map(prior => prior.peer)).not.toContain(turn.peer);
        expect(turn.board.assignments.some(item => item.result?.startsWith('Old '))).toBe(false);
        expect(turn.board.knowledge).toEqual([]);
        return turn.phase === 'verification' ? accept : 'Fresh evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: next.client, maxTokens: 1_000,
        recording: { store, id: 'restricted-restart', resume: true, restartChanged: true },
      })).resolves.toBe('Fresh evidence');
      expect(next.turns.filter(turn => turn.phase === 'work')).toHaveLength(2);
      const saved = await store.read('restricted-restart');
      expect(saved.events.some(event => event.type === 'objective.recovery-planned')).toBe(false);
      expect(saved.baseline).toEqual(prior.baseline);
      expect(saved.revision).toBe(prior.revision);
      expect(saved.limits.maxTokens).toBe(100);
      expect(saved.usage.totalTokens).toBe(prior.usage.totalTokens + 12);
    });

    it('preserves valid restricted work and checkpoint knowledge on unchanged default resume', async () => {
      writeFileSync(join(root, 'a.txt'), 'Stable A');
      const first = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        return (await readInput('a.txt')).content;
      });
      const options = { sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt'] };
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: first.client, recording: { store, id: 'restricted-resume' },
      })).rejects.toThrow('Disconnected');
      await store.withRun('restricted-resume', true, async (saved, save) => {
        saved!.knowledge.push({ from: 'super-1', text: 'Saved checkpoint evidence' });
        await save(saved!);
      });
      const prior = await store.read('restricted-resume');
      expect(prior.knowledge).toHaveLength(1);
      const next = harness(turn => {
        expect(turn.phase).not.toBe('work');
        expect(turn.board.knowledge).toEqual(prior.knowledge);
        return turn.phase === 'verification' ? accept : 'Resumed evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: next.client, recording: { store, id: 'restricted-resume', resume: true },
      })).resolves.toBe('Resumed evidence');
    });

    it.each(['../outside.txt', 'C:\\outside.txt', 'folder/', 'folder', 'link.txt'])(
      'refuses unsafe restricted input %s before creating peers', async path => {
        mkdirSync(join(root, 'folder'));
        writeFileSync(join(root, 'regular.txt'), 'Regular');
        if (path === 'link.txt') symlinkSync(join(root, 'regular.txt'), join(root, path));
        const h = harness(() => 'Unused');
        await expect(runSuperAgentSwarm('Investigate', {
          client: h.client, sessionConfig: { workingDirectory: root }, readOnlyFiles: [path],
        })).rejects.toThrow();
        expect(h.configs).toHaveLength(0);
      },
    );

    it('invalidates an actual board-observed dependent of a changed restricted read', async () => {
      writeFileSync(join(root, 'a.txt'), 'Original A');
      writeFileSync(join(root, 'b.txt'), 'Stable B');
      let release!: () => void;
      const readA = new Promise<void>(resolve => { release = resolve; });
      const first = harness(async (turn, board, readInput) => {
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        if (turn.details.startsWith('Advance')) {
          await readInput('a.txt');
          release();
          return 'A evidence';
        }
        await readA;
        // Wait for A's recorder-owned completion, then actually observe its result.
        let status: { assignments: { state: string; result?: string }[] };
        let attempts = 0;
        do {
          await new Promise(resolve => setTimeout(resolve, 5));
          status = JSON.parse(await board({ action: 'status' }));
        } while (status.assignments[0]!.state !== 'done' && ++attempts < 100);
        expect(status.assignments[0]!.state).toBe('done');
        await readInput('b.txt');
        return `B depends on ${status.assignments[0]!.result}`;
      });
      const options = { sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt', 'b.txt'] };
      await expect(runSuperAgentSwarm('Investigate', {
        ...options, client: first.client, recording: { store, id: 'restricted-dependent' },
      })).rejects.toThrow('Disconnected');
      expect((await store.read('restricted-dependent')).assignments[1]!.recovery!.dependencies).toEqual([1]);
      writeFileSync(join(root, 'a.txt'), 'Changed A');
      const next = harness(turn => turn.phase === 'verification' ? accept : 'Fresh evidence');
      await runSuperAgentSwarm('Investigate', {
        ...options, client: next.client,
        recording: { store, id: 'restricted-dependent', resume: true, recoverChanged: true },
      });
      expect(next.turns.filter(turn => turn.phase === 'work')).toHaveLength(2);
      expect((await store.read('restricted-dependent')).events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
        retained: [], invalidated: [{ id: 1 }, { id: 2, reasons: ['Dependency assignment 1 was invalidated.'] }],
      });
    });

    it.each(['allowed inputs', 'execution context', 'completion provenance'] as const)(
      'invalidates restricted evidence when %s changes on default resume', async change => {
        writeFileSync(join(root, 'a.txt'), 'A');
        writeFileSync(join(root, 'b.txt'), 'B');
        const first = harness(async (turn, _board, readInput) => {
          if (turn.phase === 'synthesis') throw new Error('Disconnected');
          return (await readInput('a.txt')).content;
        });
        await expect(runSuperAgentSwarm('Investigate', {
          client: first.client, sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt'],
          recording: { store, id: 'restricted-config' },
        })).rejects.toThrow('Disconnected');
        if (change === 'completion provenance') {
          await store.withRun('restricted-config', true, async (saved, save) => {
            saved!.assignments.forEach(item => { item.result = 'Tampered evidence'; });
            await save(saved!);
          });
        }
        const next = harness(turn => {
          expect(turn.board.assignments.some(item => item.result === 'A' || item.result === 'Tampered evidence')).toBe(false);
          return turn.phase === 'verification' ? accept : 'Fresh evidence';
        });
        await runSuperAgentSwarm('Investigate', {
          client: next.client, sessionConfig: { workingDirectory: root },
          readOnlyFiles: change === 'allowed inputs' ? ['a.txt', 'b.txt'] : ['a.txt'],
          context: change === 'execution context' ? 'New context' : undefined,
          recording: { store, id: 'restricted-config', resume: true },
        });
        expect(next.turns.filter(turn => turn.phase === 'work')).toHaveLength(2);
        expect((await store.read('restricted-config')).events.find(event => event.type === 'objective.recovery-planned')?.data).toMatchObject({
          retained: [], invalidated: [
            { id: 1, reasons: expect.arrayContaining([change === 'completion provenance'
              ? 'Assignment completion provenance does not match.' : 'Execution context changed.']) },
            { id: 2, reasons: expect.arrayContaining([change === 'completion provenance'
              ? 'Assignment completion provenance does not match.' : 'Execution context changed.']) },
          ],
        });
      },
    );

    it('refuses restricted input replacement after an observed read', async () => {
      writeFileSync(join(root, 'a.txt'), 'Original');
      const h = harness(async (turn, _board, readInput) => {
        if (turn.phase === 'work') {
          await readInput('a.txt');
          writeFileSync(join(root, 'a.txt'), 'Changed');
        }
        return turn.phase === 'verification' ? accept : 'Evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: h.client, sessionConfig: { workingDirectory: root }, readOnlyFiles: ['a.txt'],
      })).rejects.toThrow('Restricted input changed');
      expect(h.turns.some(turn => turn.phase === 'verification')).toBe(false);
    });

    it('keeps rejection lockouts and the revision ceiling when recovering changed work', async () => {
      const first = harness(turn => {
        if (turn.phase === 'verification') return JSON.stringify({ verdict: 'revise', evidence: 'Must correct the artifact' });
        if (turn.details?.startsWith('Replan')) throw new Error('Interrupted revision');
        return 'Rejected evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, maxPeers: 2,
        recording: { store, id: 'recover-lockout' },
      })).rejects.toThrow('Interrupted revision');
      const prior = await store.read('recover-lockout');
      expect(prior.revision).toBe(1);
      writeFileSync(join(root, 'external.txt'), 'Changed externally');
      const next = harness(turn => {
        expect(first.turns.map(prior => prior.peer)).not.toContain(turn.peer);
        expect(turn.board.assignments.some(item => item.result === 'Rejected evidence')).toBe(false);
        return turn.phase === 'verification' ? accept : 'Corrected evidence';
      });
      await runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, maxPeers: 2,
        recording: { store, id: 'recover-lockout', resume: true, recoverChanged: true },
      });
      expect(next.turns.some(turn => turn.details?.includes('Must correct the artifact'))).toBe(true);
      expect((await store.read('recover-lockout')).revision).toBe(1);
    });

    it('refuses recovery before opening peers when the original cumulative budget is exhausted', async () => {
      const first = harness(turn => {
        first.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        return 'Evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, maxTokens: 3,
        recording: { store, id: 'recover-exhausted' },
      })).rejects.toThrow('token budget exhausted');
      const next = harness(() => 'Unused');
      writeFileSync(join(root, 'external.txt'), 'External change');
      await expect(runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, maxTokens: 1_000,
        recording: { store, id: 'recover-exhausted', resume: true, recoverChanged: true },
      })).rejects.toThrow('exhausted its cumulative budget');
      expect(next.configs).toHaveLength(0);
    });

    it('injects only relevant verified memory as untrusted reference data', async () => {
      const h = harness(turn => {
        const memory = (turn as Turn & { memory: { trust: string; entries: { id: string }[] } }).memory;
        expect(memory.trust).toContain('Untrusted');
        expect(memory.entries.map(entry => entry.id)).toEqual(['testing']);
        return turn.phase === 'verification' ? accept : 'Evidence';
      });
      await runSuperAgentSwarm('Check testing', {
        client: h.client, sessionConfig: { workingDirectory: root },
        memory: { entries: [
          { id: 'testing', text: 'Testing uses Vitest', provenance: ['package.json'], verifiedAt: new Date().toISOString() },
          { id: 'unrelated', text: 'Database migration', provenance: ['schema.sql'], verifiedAt: new Date().toISOString() },
        ] },
      });
    });

    it.each(['expiration', 'file hash'])('omits memory invalidated by %s before later verification', async invalidation => {
      let now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
      writeFileSync(join(root, 'testing.txt'), 'Original evidence');
      const h = harness(turn => {
        if (turn.phase === 'verification') {
          expect(turn.memory).toBeUndefined();
          return accept;
        }
        expect(turn.memory?.entries.map(entry => entry.id)).toEqual(['testing']);
        if (turn.phase === 'synthesis') {
          if (invalidation === 'expiration') now += 1_000;
          else writeFileSync(join(root, 'testing.txt'), 'Changed evidence');
        }
        return 'Evidence';
      });
      try {
        await runSuperAgentSwarm('Check testing', {
          client: h.client, sessionConfig: { workingDirectory: root },
          memory: { entries: [{
            id: 'testing', text: 'Testing evidence', provenance: ['testing.txt'],
            verifiedAt: new Date(now - 1_000).toISOString(),
            expiresAt: invalidation === 'expiration' ? new Date(now + 500).toISOString() : undefined,
            fileConditions: [{ path: 'testing.txt', sha256: createHash('sha256').update('Original evidence').digest('hex') }],
          }] },
        });
      } finally {
        clock.mockRestore();
      }
      expect(h.turns.at(-1)!.phase).toBe('verification');
    });

    it('retains reported usage and never relaxes a saved ceiling during resume', async () => {
      const first = harness(turn => {
        first.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        if (turn.phase === 'synthesis') throw new Error('Disconnected');
        return 'Evidence';
      });
      await expect(runSuperAgentSwarm('Investigate', {
        client: first.client, sessionConfig: { workingDirectory: root }, maxTokens: 100,
        recording: { store, id: 'budget' },
      })).rejects.toThrow('Disconnected');
      const previousUsage = (await store.read('budget')).usage.totalTokens;
      const onUsage = vi.fn();
      const next = harness(turn => {
        next.emitUsage(turn.peer, { inputTokens: 2, outputTokens: 1, estimatedCost: 0.01 });
        return turn.phase === 'verification' ? accept : 'Answer';
      });
      await runSuperAgentSwarm('Investigate', {
        client: next.client, sessionConfig: { workingDirectory: root }, maxTokens: 1_000, onUsage,
        recording: { store, id: 'budget', resume: true },
      });
      const checkpoint = await store.read('budget');
      expect(checkpoint.limits.maxTokens).toBe(100);
      expect(checkpoint.usage.totalTokens).toBe(previousUsage + 6);
      expect(onUsage).toHaveBeenLastCalledWith(expect.objectContaining({ totalTokens: previousUsage + 6 }));
    });

    it('records cleanup errors as failure rather than a completed result', async () => {
      const h = harness(turn => turn.phase === 'verification' ? accept : 'Answer');
      h.close.mockRejectedValue(new Error('Close failed'));
      await expect(runSuperAgentSwarm('Investigate', {
        client: h.client, sessionConfig: { workingDirectory: root }, recording: { store, id: 'cleanup' },
      })).rejects.toThrow('clean up');
      const checkpoint = await store.read('cleanup');
      expect(checkpoint.status).toBe('failed');
      expect(checkpoint.answer).toBeUndefined();
    });
  });

  it('reports cumulative usage including synthesis and verification', async () => {
    const onUsage = vi.fn();
    const h = harness(turn => {
      h.emitUsage(turn.peer, { inputTokens: 10, outputTokens: 5, estimatedCost: 0.1, model: 'test-model' });
      return turn.phase === 'verification' ? accept : 'Evidence';
    });
    await runSuperAgentSwarm('Test', {
      client: h.client, sessionConfig: {}, maxTokens: 100, maxEstimatedCost: 1, onUsage,
    });
    expect(onUsage).toHaveBeenLastCalledWith(expect.objectContaining({
      inputTokens: 40, outputTokens: 20, totalTokens: 60, estimatedCost: 0.4, unpricedUsageEvents: 0,
    }));
  });

  it.each([
    { maxTokens: 25, expected: 'token budget exhausted' },
    { maxEstimatedCost: 0.15, expected: 'cost budget exhausted' },
  ])('cancels the objective at a cumulative usage ceiling: $expected', async ({ expected, ...limits }) => {
    const h = harness(turn => {
      h.emitUsage(turn.peer, { inputTokens: 10, outputTokens: 5, estimatedCost: 0.1 });
      return 'Not verified';
    });
    await expect(runSuperAgentSwarm('Test', { client: h.client, sessionConfig: {}, ...limits })).rejects.toThrow(expected);
    expect(h.turns.every(turn => turn.phase === 'work')).toBe(true);
    expect(h.abort).toHaveBeenCalled();
    expect(h.close).toHaveBeenCalledTimes(h.configs.length);
  });

  it('rejects missing per-turn usage even when another peer reports usage', async () => {
    const h = harness(turn => {
      if (turn.peer === 'super-2') h.emitUsage(turn.peer, { inputTokens: 1, outputTokens: 1 });
      return 'Evidence';
    });
    await expect(runSuperAgentSwarm('Test', {
      client: h.client, sessionConfig: {}, maxTokens: 100,
    })).rejects.toThrow('reported no usage');
  });

  it('fails explicitly when cost pricing or token usage is unavailable', async () => {
    const unknown = harness(turn => {
      unknown.emitUsage(turn.peer, { inputTokens: 1, outputTokens: 1, model: 'unpriced-model' });
      return 'Evidence';
    });
    await expect(runSuperAgentSwarm('Test', {
      client: unknown.client, sessionConfig: {}, maxEstimatedCost: 1,
    })).rejects.toThrow('no pricing');
    const invalid = harness(turn => {
      invalid.emitUsage(turn.peer, { inputTokens: NaN, outputTokens: 1 });
      return 'Evidence';
    });
    await expect(runSuperAgentSwarm('Test', {
      client: invalid.client, sessionConfig: {}, maxTokens: 100,
    })).rejects.toThrow('invalid token usage');
  });

  it('bounds unresponsive work with the objective deadline', async () => {
    const h = harness(() => new Promise<string>(() => {}));
    await expect(runSuperAgentSwarm('Test', {
      client: h.client, sessionConfig: {}, maxDurationMs: 20,
    })).rejects.toThrow('duration budget exhausted');
    expect(h.abort).toHaveBeenCalledTimes(2);
    expect(h.close).toHaveBeenCalledTimes(2);
  });

  it('bounds session creation and closes sessions that arrive after the deadline', async () => {
    const h = harness(() => 'Unused');
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const client = { createSession: async (config: SquadSessionConfig) => {
      await waiting;
      return h.client.createSession(config);
    } };
    await expect(runSuperAgentSwarm('Test', {
      client, sessionConfig: {}, maxDurationMs: 20,
    })).rejects.toThrow('duration budget exhausted');
    release();
    await vi.waitFor(() => expect(h.close).toHaveBeenCalledTimes(2));
    expect(h.turns).toHaveLength(0);
  });

  it('scales on delegation, merges evidence, delivers peer mail and elects a temporary synthesizer', async () => {
    const h = harness(async (turn, board) => {
      if (turn.phase === 'verification') {
        expect(h.turns.filter(t => t.phase !== 'verification').map(t => t.peer)).not.toContain(turn.peer);
        expect(turn.details).toBe('One reviewed answer');
        return accept;
      }
      if (turn.phase === 'synthesis') {
        expect(turn.peer).toBe('super-3');
        expect(turn.board.knowledge).toContainEqual({ from: 'super-3', text: 'Measured result: 17' });
        expect(turn.board.assignments.some(a => a.result === 'Message incorporated')).toBe(true);
        return 'One reviewed answer';
      }
      if (turn.details.startsWith('Advance')) {
        await board({ action: 'claim', text: 'output.txt' });
        await board({ action: 'delegate', text: 'Measure the fixture' });
        expect(await board({ action: 'delegate', text: 'Measure  THE fixture' })).toContain('Already assigned');
        await board({ action: 'nominate', target: 'super-3' });
      } else if (turn.details === 'Measure the fixture') {
        const status = JSON.parse(await board({ action: 'status' }));
        expect(status.assignments.find((task: { text: string }) => task.text === turn.details).state).toBe('working');
        await board({ action: 'join', text: 'measurement' });
        await board({ action: 'publish', text: 'Measured result: 17' });
        await board({ action: 'message', target: 'super-1', text: 'Use measured value 17' });
      } else if (turn.board.inbox.some(msg => msg.from === 'super-3' && msg.text.includes('17'))) {
        return 'Message incorporated';
      }
      return 'Done';
    });
    const permission = vi.fn(() => ({ kind: 'denied-by-rules' as const }));
    const config = { model: 'test-model', workingDirectory: 'example', onPermissionRequest: permission, availableTools: ['read', 'task'] };
    await expect(runSuperAgentSwarm('Calculate the result', { client: h.client, sessionConfig: config, maxPeers: 3 })).resolves.toBe('One reviewed answer');
    expect(h.peak()).toBe(3);
    expect(new Set(h.configs.map(c => c.systemMessage?.content)).size).toBe(1);
    for (const c of h.configs) {
      expect(c.onPermissionRequest).toBeTypeOf('function');
      expect(c.availableTools).toEqual(['read', 'swarm_board']);
      expect(c.model).toBe(config.model);
    }
    expect(h.close).toHaveBeenCalledTimes(h.configs.length);
  });

  it('reuses idle peers at capacity and replans after a rejected synthesis', async () => {
    let reviews = 0;
    const h = harness(async (turn, board) => {
      if (turn.phase === 'verification') return ++reviews === 1 ? '{"verdict":"revise","evidence":"missing edge case"}' : accept;
      if (turn.phase === 'synthesis') return reviews ? 'Corrected' : 'First draft';
      if (turn.details.startsWith('Advance')) {
        for (const text of ['A', 'B', 'C']) await board({ action: 'delegate', text });
        await board({ action: 'delegate', text: 'A', independent: true });
      }
      return 'Evidence';
    });
    await expect(runSuperAgentSwarm('Test', { client: h.client, sessionConfig: {}, maxPeers: 2 })).resolves.toBe('Corrected');
    expect(h.peak()).toBe(2);
    expect(new Set(h.turns.filter(t => t.details === 'A').map(t => t.peer)).size).toBe(2);
    expect(h.turns.some(t => t.details?.startsWith('Replan') && t.details.includes('missing edge case'))).toBe(true);
    expect(reviews).toBe(2);
  });

  it('locks all contributors and the rejecting reviewer out of the next revision, even at capacity', async () => {
    const rejectedRound = new Set<string>();
    let reviews = 0;
    const h = harness(async (turn, board) => {
      if (turn.phase === 'verification') {
        if (++reviews === 1) {
          rejectedRound.add(turn.peer);
          return '{"verdict":"revise","evidence":"missing edge case"}';
        }
        expect(rejectedRound.has(turn.peer)).toBe(false);
        return accept;
      }
      if (!reviews) rejectedRound.add(turn.peer);
      else {
        expect(rejectedRound.has(turn.peer)).toBe(false);
        const retiredBoard = h.configs[0]!.tools!.find(t => t.name === 'swarm_board')!;
        expect(() => retiredBoard.handler({ action: 'delegate', text: 'Advise on revision' }, {
          sessionId: 'retired', toolCallId: 'retired', toolName: retiredBoard.name, arguments: {},
        })).toThrow('no longer eligible');
        expect(JSON.parse(await board({ action: 'status' })).peers.every(
          (peer: { id: string }) => !rejectedRound.has(peer.id),
        )).toBe(true);
      }
      return turn.phase === 'synthesis' ? 'Reviewed result' : 'Evidence';
    });
    await expect(runSuperAgentSwarm('Correct the result', {
      client: h.client, sessionConfig: {}, maxPeers: 2,
    })).resolves.toBe('Reviewed result');
    expect(h.peak()).toBe(2);
    expect(h.close).toHaveBeenCalledTimes(h.configs.length);
  });

  it.each([
    'denied-by-rules',
    'denied-interactively-by-user',
    'denied-no-approval-rule-and-could-not-request-from-user',
  ] as const)('does not publish success after permission outcome %s', async kind => {
    const permission = vi.fn(() => ({ kind }));
    const request = { kind: 'write' as const, toolCallId: 'write-1' };
    const invocation = { sessionId: 'session-1' };
    const h = harness(async () => {
      expect(await h.configs[0]!.onPermissionRequest!(request, invocation)).toEqual({ kind });
      return 'Must not be presented';
    });
    await expect(runSuperAgentSwarm('Write a file', {
      client: h.client, sessionConfig: { onPermissionRequest: permission },
    })).rejects.toThrow(`Swarm permission denied: write (${kind})`);
    expect(permission).toHaveBeenCalledWith(request, invocation);
    expect(h.turns.every(t => t.phase === 'work')).toBe(true);
    expect(h.close).toHaveBeenCalledTimes(h.configs.length);
  });

  it('forwards interactive approvals and reports approval handler failures without a success fallback', async () => {
    const permission = vi.fn(() => ({ kind: 'approve-once' as const }));
    const h = harness(async turn => {
      if (turn.phase === 'work') {
        expect(await h.configs[0]!.onPermissionRequest!({ kind: 'read' }, {
          sessionId: 'session-1',
        })).toEqual({ kind: 'approve-once' });
      }
      return turn.phase === 'verification' ? accept : 'Evidence';
    });
    await expect(runSuperAgentSwarm('Inspect a fixture', {
      client: h.client, sessionConfig: { onPermissionRequest: permission },
    })).resolves.toBe('Evidence');
    expect(permission).toHaveBeenCalled();

    const failed = harness(async () => {
      await failed.configs[0]!.onPermissionRequest!({ kind: 'write' }, { sessionId: 'session-1' });
      return 'Must not be presented';
    });
    await expect(runSuperAgentSwarm('Inspect a fixture', {
      client: failed.client, sessionConfig: {
        onPermissionRequest: () => { throw new Error('Approval transport unavailable'); },
      },
    })).rejects.toThrow('Approval transport unavailable');
    expect(failed.close).toHaveBeenCalledTimes(failed.configs.length);
  });

  it('lets a freed peer accept queued work while the original peers are still waiting', async () => {
    let unblock!: () => void;
    const waiting = new Promise<void>(resolve => { unblock = resolve; });
    const h = harness(async (turn, board) => {
      if (turn.phase === 'verification') return accept;
      if (turn.phase === 'synthesis') return 'Both checks complete';
      if (turn.details.startsWith('Advance')) {
        await board({ action: 'delegate', text: 'First check' });
        await board({ action: 'delegate', text: 'Second check' });
        await waiting;
      } else if (turn.details.startsWith('Independently')) {
        await waiting;
      } else if (turn.details === 'Second check') {
        unblock();
      }
      return 'Checked';
    });
    await expect(runSuperAgentSwarm('Test', { client: h.client, sessionConfig: {}, maxPeers: 3 })).resolves.toBe('Both checks complete');
    expect(h.turns.filter(t => t.details?.endsWith(' check')).map(t => t.peer)).toEqual(['super-3', 'super-3']);
  });

  it('does not present an unverified result after repeated disagreement or a session failure', async () => {
    const h = harness(t => t.phase === 'verification' ? '{"verdict":"revise","evidence":"no reproducer"}' : 'Draft');
    await expect(runSuperAgentSwarm('Test', { client: h.client, sessionConfig: {} })).rejects.toThrow('no reproducer');
    expect(h.turns.filter(t => t.phase === 'verification')).toHaveLength(3);
    expect(h.close).toHaveBeenCalledTimes(h.configs.length);

    const broken = harness(() => { throw new Error('Model unavailable'); });
    await expect(runSuperAgentSwarm('Test', { client: broken.client, sessionConfig: {} })).rejects.toThrow('Model unavailable');
    expect(broken.turns.every(t => t.phase === 'work')).toBe(true);
    expect(broken.close).toHaveBeenCalledTimes(2);
  });

  it('cancels in-flight work, closes private sessions and launches no further turns', async () => {
    const controller = new AbortController();
    let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const abort = vi.fn(async () => { release(); });
    const h = harness(async t => {
      if (t.peer === 'super-2') controller.abort(new Error('Stopped by user'));
      await wait;
      return 'Should not be shown';
    }, abort);
    await expect(runSuperAgentSwarm('Test', { client: h.client, sessionConfig: {}, signal: controller.signal })).rejects.toThrow('Stopped by user');
    expect(abort).toHaveBeenCalledTimes(2);
    expect(h.close).toHaveBeenCalledTimes(2);
    expect(h.turns).toHaveLength(2);
  });
});

describe('swarm initialization and native dispatch', () => {
  let root: string;
  const projectFile = (...parts: string[]) => readFileSync(join(root, ...parts), 'utf8');
  const cli = (...args: string[]) => execFileSync(process.execPath, [join(process.cwd(), 'packages', 'squad-cli', 'dist', 'cli-entry.js'), ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, SQUAD_NONINTERACTIVE: '1', NO_COLOR: '1' },
  });
  beforeEach(() => {
    root = mkdtempSync(join(process.cwd(), 'test-fixtures', 'squad-swarm-init-test-'));
    execFileSync('git', ['init', '--quiet', root]);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('ordinary CLI init accepts one objective and installs addressable copies and a working mode switch', () => {
    const out = cli('init', 'Compare two search strategies', '--no-workflows', '--client', 'copilot');
    expect(out).toContain('Super Agent swarm ready');
    expect(projectFile('.squad', '.init-prompt')).toBe('Compare two search strategies');
    const roster = projectFile('.squad', 'team.md');
    expect(isSwarmRoster(roster)).toBe(true);
    expect(readdirSync(join(root, '.squad', 'agents')).sort()).toEqual(['super-1', 'super-2']);
    for (const id of ['super-1', 'super-2']) {
      expect(roster).toContain(`| ${id} | Super Agent |`);
      expect(projectFile('.squad', 'agents', id, 'charter.md')).toBe(SUPER_AGENT_CHARTER);
    }
    const native = projectFile('.github', 'agents', 'lemmings.agent.md');
    expect(native.indexOf(SWARM_ROSTER_MARKER)).toBeGreaterThan(-1);
    expect(native.indexOf(SWARM_ROSTER_MARKER)).toBeLessThan(native.indexOf('## Init Mode'));
    expect(native).toContain('Confirmed missing in a fresh local project');
    for (const host of ['claude', 'codex', 'kiro', 'opencode', 'antigravity', 'cursor'] as const) {
      const digest = buildCoordinatorInstructions(host);
      expect(digest).toContain(SWARM_ROSTER_MARKER);
      expect(digest.indexOf(SWARM_ROSTER_MARKER)).toBeLessThan(digest.indexOf('0. **Init Mode'));
    }
    cli('upgrade');
    expect(projectFile('.squad', 'team.md')).toBe(roster);
    expect(readdirSync(join(root, '.squad', 'agents')).sort()).toEqual(['super-1', 'super-2']);
  });

  it('keeps explicit SDK agents and existing charters out of swarm mode on re-init', async () => {
    const options = { teamRoot: root, projectName: 'Legacy', configFormat: 'markdown' as const };
    await initSquad({ ...options, agents: [{ name: 'dallas', role: 'Engineer' }] });
    const roster = projectFile('.squad', 'team.md');
    const charter = join(root, '.squad', 'agents', 'dallas', 'charter.md');
    writeFileSync(charter, '# Custom project charter');
    await initSquad(options);
    expect(isSwarmRoster(roster)).toBe(false);
    expect(roster).toContain('| dallas | Engineer |');
    expect(projectFile('.squad', 'team.md')).toBe(roster);
    expect(readFileSync(charter, 'utf8')).toBe('# Custom project charter');
    expect(existsSync(join(root, '.squad', 'agents', 'super-1'))).toBe(false);
  });

  it('keeps role-based casting opt-in and does not create a shadow team in linked projects', async () => {
    const options = { teamRoot: root, projectName: 'Opt-in', configFormat: 'markdown' as const };
    cli('init', '--roles', '--no-workflows');
    const roster = projectFile('.squad', 'team.md');
    expect(isSwarmRoster(roster)).toBe(false);
    expect(projectFile('.squad', '.init-roles')).toBe('1');
    expect(existsSync(join(root, '.squad', 'agents', 'rai', 'charter.md'))).toBe(true);
    const linked = join(root, 'satellite');
    mkdirSync(join(linked, '.squad'), { recursive: true });
    writeFileSync(join(linked, '.squad', 'config.json'), JSON.stringify({ version: 1, teamRoot: '..' }));
    await initSquad({ ...options, teamRoot: linked });
    expect(existsSync(join(linked, '.squad', 'team.md'))).toBe(false);
    expect(existsSync(join(linked, '.squad', 'agents'))).toBe(false);
    expect(projectFile('.squad', 'team.md')).toBe(roster);
  });
});
