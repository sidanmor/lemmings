import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  board: {
    assignments: { text: string; owner: string; state: string; result?: string }[];
    knowledge: { from: string; text: string }[];
    inbox: { from: string; text: string }[];
  };
}
type Board = (args: Record<string, unknown>) => Promise<string>;
const accept = JSON.stringify({ verdict: 'accept', evidence: 'Checked the output against the fixture.' });

function harness(
  respond: (turn: Turn, board: Board) => Promise<string> | string,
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
          })));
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
