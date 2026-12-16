import { PassThrough } from 'node:stream';
import { createInterface, type Interface } from 'node:readline/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSuperAgentSwarm } from '@bradygaster/squad-sdk';
import { withObjectiveRuntime } from '../packages/squad-cli/src/cli/commands/objective-runtime.js';

const client = vi.hoisted(() => ({ disconnect: vi.fn(async () => []) }));
vi.mock('@bradygaster/squad-sdk/client', () => ({ SquadClient: class { constructor() { return client; } } }));
vi.mock('@bradygaster/squad-sdk', () => ({ runSuperAgentSwarm: vi.fn() }));
vi.mock('node:readline/promises', async original => ({
  ...await original<typeof import('node:readline/promises')>(), createInterface: vi.fn(),
}));

let input: PassThrough;
let terminal: Interface;
let restoreTTY: () => void;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(runSuperAgentSwarm).mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const descriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  restoreTTY = () => {
    if (descriptor) Object.defineProperty(process.stdin, 'isTTY', descriptor);
    else Reflect.deleteProperty(process.stdin, 'isTTY');
  };
  Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true });
  input = new PassThrough();
  const readline = await vi.importActual<typeof import('node:readline/promises')>('node:readline/promises');
  terminal = readline.createInterface({ input, output: new PassThrough(), terminal: false });
  vi.mocked(createInterface).mockReturnValue(terminal);
});
afterEach(() => {
  terminal.close();
  input.destroy();
  restoreTTY();
  vi.restoreAllMocks();
});

function offers(): string[] {
  return vi.mocked(console.error).mock.calls
    .map(([text]) => /Reply "approve ([^"]+)"/.exec(String(text))?.[1])
    .filter((id): id is string => !!id);
}

async function answerPermission(number: number, decision = 'approve'): Promise<string> {
  await vi.waitFor(() => expect(offers()).toHaveLength(number));
  const id = offers()[number - 1]!;
  input.write(`${decision} ${id}\n`);
  return id;
}

describe('objective runtime approval lifecycle', () => {
  it.each(['tool', 'acceptance'] as const)('isolates a denied %s from subsequent matrix cases without retrying it', async kind => {
    vi.mocked(runSuperAgentSwarm).mockImplementationOnce(async (_objective, options) => {
      const request = () => kind === 'tool'
        ? options.sessionConfig.onPermissionRequest!({ kind: 'shell', fullCommandText: 'denied case command' }, { sessionId: 'case-1' })
        : options.checkAcceptance!({ id: 'command', kind: 'command', command: process.execPath, args: ['--version'] }, options.signal!);
      await expect(request()).rejects.toThrow('Permission denied');
      await expect(request()).rejects.toThrow('Permission denied');
      expect(offers()).toHaveLength(1);
      throw new Error('Case failed after denial');
    }).mockImplementationOnce(async (_objective, options) => {
      await options.sessionConfig.onPermissionRequest!({ kind: 'shell', fullCommandText: 'next case command' }, { sessionId: 'case-2' });
      return 'Next case passed';
    });
    await withObjectiveRuntime(process.cwd(), async runtime => {
      const failed = expect(runtime.execute('First case', {})).rejects.toThrow('Case failed after denial');
      const deniedId = await answerPermission(1, 'deny');
      await failed;
      const worktree = runtime.authorize({ command: 'git', args: ['worktree', 'add', 'next-case'], cwd: process.cwd() })
        .then(() => undefined, error => error);
      await vi.waitFor(() => expect(offers()).toHaveLength(2));
      input.write(`approve ${deniedId}\n`);
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining('No matching pending permission'));
      await answerPermission(2);
      expect(await worktree).toBeUndefined();
      const next = runtime.execute('Next case', {});
      await answerPermission(3);
      await expect(next).resolves.toBe('Next case passed');
    });
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });

  it('cancels a timed-out execution gate before accepting the next worktree approval', async () => {
    const execution = new AbortController();
    const question = vi.spyOn(terminal, 'question');
    vi.mocked(runSuperAgentSwarm).mockImplementationOnce(async (_objective, options) => {
      return String(await options.checkAcceptance!({ id: 'gate', kind: 'human', description: 'Inspect this case' }, execution.signal));
    }).mockImplementationOnce(async (_objective, options) => {
      return (await options.checkAcceptance!({ id: 'next-gate', kind: 'human', description: 'Inspect next case' }, options.signal!)).passed
        ? 'Next case passed' : 'Not approved';
    });
    await withObjectiveRuntime(process.cwd(), async runtime => {
      const failed = expect(runtime.execute('Expired case', {})).rejects.toThrow();
      await vi.waitFor(() => expect(question).toHaveBeenCalledTimes(1));
      execution.abort(new Error('Case duration budget exhausted'));
      const cancelledQuestion = question.mock.calls[0]![1]!.signal!.aborted;
      if (!cancelledQuestion) process.emit('SIGINT');
      await failed;
      expect(cancelledQuestion).toBe(true);
      const worktree = runtime.authorize({ command: 'git', args: ['worktree', 'add', 'next-case'], cwd: process.cwd() });
      await answerPermission(1);
      await worktree;
      const next = runtime.execute('Next case', {});
      await vi.waitFor(() => expect(question).toHaveBeenCalledTimes(2));
      input.write('approve next-gate\n');
      await expect(next).resolves.toBe('Next case passed');
    });
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });

  it('still cancels an execution gate when the entire runtime is interrupted', async () => {
    const question = vi.spyOn(terminal, 'question');
    vi.mocked(runSuperAgentSwarm).mockImplementationOnce(async (_objective, options) => {
      return String(await options.checkAcceptance!({ id: 'gate', kind: 'human', description: 'Inspect case' }, new AbortController().signal));
    });
    await withObjectiveRuntime(process.cwd(), async runtime => {
      const cancelled = expect(runtime.execute('Interrupted case', {})).rejects.toThrow();
      await vi.waitFor(() => expect(question).toHaveBeenCalledTimes(1));
      process.emit('SIGINT');
      await cancelled;
      expect(runtime.signal.aborted).toBe(true);
      await expect(runtime.authorize({ command: 'git', args: ['status'], cwd: process.cwd() })).rejects.toThrow('Permission denied');
      expect(offers()).toHaveLength(0);
    });
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });
});
