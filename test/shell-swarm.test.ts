import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { render } from 'ink';
import { render as renderTerminal } from 'ink-testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isSwarmRoster, runSuperAgentSwarm, SWARM_ROSTER_MARKER } from '@bradygaster/squad-sdk';
import { loadLatestSession, runShell } from '../packages/squad-cli/src/cli/shell/index.js';

const client = vi.hoisted(() => ({ createSession: vi.fn(), disconnect: vi.fn(), listModels: vi.fn(async () => []) }));
vi.mock('@bradygaster/squad-sdk/client', async (original) => ({
  ...await original<typeof import('@bradygaster/squad-sdk/client')>(),
  SquadClient: class { constructor() { return client; } },
}));
vi.mock('@bradygaster/squad-sdk', async (original) => ({
  ...await original<typeof import('@bradygaster/squad-sdk')>(), runSuperAgentSwarm: vi.fn(),
}));
vi.mock('ink', async (original) => {
  const ink = await original<typeof import('ink')>();
  return { ...ink, render: vi.fn(ink.render) };
});

const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const swarm = vi.mocked(runSuperAgentSwarm);
let root: string;
let ui: ReturnType<typeof renderTerminal> | undefined;
let exit: () => void;
let finished: Promise<void> | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'squad-shell-swarm-test-'));
  execFileSync('git', ['init', '--quiet', root]);
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true });
  vi.stubEnv('NO_COLOR', '1');
  swarm.mockReset().mockResolvedValue('One shared result');
  client.createSession.mockReset();
  client.disconnect.mockReset();
});

async function stop() {
  ui?.unmount();
  exit?.();
  await finished;
  ui?.cleanup();
  ui = undefined;
}

afterEach(async () => {
  try { await stop(); } finally {
    finished = undefined;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
    else Reflect.deleteProperty(process.stdin, 'isTTY');
    rmSync(root, { recursive: true, force: true });
  }
});

async function start() {
  const stopped = new Promise<void>(resolve => { exit = resolve; });
  vi.mocked(render).mockImplementationOnce(tree => {
    ui = renderTerminal(tree);
    return { ...ui, waitUntilExit: () => stopped } as ReturnType<typeof render>;
  });
  finished = runShell();
  await vi.waitFor(() => expect(ui?.lastFrame()).toBeTruthy());
}

function roster(marked: boolean) {
  mkdirSync(join(root, '.squad'), { recursive: true });
  const names = marked ? ['super-1', 'super-2'] : ['Ada'];
  for (const name of names) {
    const dir = join(root, '.squad', 'agents', name.toLowerCase());
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'charter.md'), `# ${name} — Developer`);
  }
  writeFileSync(join(root, '.squad', 'team.md'), [
    marked ? SWARM_ROSTER_MARKER : '# Custom team',
    '## Members', '| Name | Role | Charter | Status |', '|---|---|---|---|',
    ...names.map(name => `| ${name} | Developer | charter | ✅ Active |`),
  ].join('\n'));
}

function submit(text: string) {
  ui!.stdin.write(text);
  ui!.stdin.write('\r');
}

const messages = () => loadLatestSession(root)?.messages.map(m => [m.role, m.content]) ?? [];
const frame = () => ui?.lastFrame() ?? '';

it('claims a stored objective once, prevents a competing /init, and treats mentions as a follow-up to Squad', async () => {
  roster(true);
  const prompt = join(root, '.squad', '.init-prompt');
  writeFileSync(join(root, '.squad', '.first-run'), '');
  writeFileSync(prompt, '  Find the cause  \n');
  let answer!: (result: string) => void;
  swarm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
  await start();
  await vi.waitFor(() => expect(swarm).toHaveBeenCalledTimes(1));
  expect(swarm).toHaveBeenCalledWith('Find the cause', expect.objectContaining({
    client, signal: expect.any(AbortSignal), timeoutMs: expect.any(Number),
    sessionConfig: expect.objectContaining({ workingDirectory: root, onPermissionRequest: expect.any(Function) }),
  }));
  expect(existsSync(prompt)).toBe(false);
  submit('/init competing objective');
  await vi.waitFor(() => expect(frame()).toContain('cancel the current operation'));
  expect(swarm).toHaveBeenCalledTimes(1);
  answer('It was the cache');
  await vi.waitFor(() => expect(frame()).toContain('It was the cache'));

  await stop();
  await start();
  const followup = '@super-1 @super-2 confirm that finding';
  submit(followup);
  await vi.waitFor(() => expect(messages()).toEqual([
    ['user', 'Find the cause'], ['agent', 'It was the cache'], ['user', followup], ['agent', 'One shared result'],
  ]));
  expect(swarm).toHaveBeenCalledTimes(2);
  expect(swarm.mock.calls[1]?.[0]).toBe(followup);
  expect(swarm.mock.calls[1]?.[1].context).toContain('[user]: Find the cause\n[Lemmings]: It was the cache');
  expect(client.createSession).not.toHaveBeenCalled();
});

it('aborts on Ctrl+C and waits for swarm teardown before disconnecting on exit', async () => {
  roster(true);
  const order: string[] = [];
  swarm.mockImplementation(async (_objective, { signal }) => {
    await new Promise<void>(resolve => signal!.addEventListener('abort', () => resolve(), { once: true }));
    order.push('cleaned');
    return 'late answer';
  });
  client.disconnect.mockImplementation(async () => { order.push('disconnect'); });
  await start();
  submit('First objective');
  await vi.waitFor(() => expect(swarm).toHaveBeenCalledTimes(1));
  ui!.stdin.write('\x03');
  await vi.waitFor(() => expect(frame()).toContain('Operation cancelled.'));
  submit('Second objective');
  await vi.waitFor(() => expect(swarm).toHaveBeenCalledTimes(2));
  await stop();
  expect(order).toEqual(['cleaned', 'cleaned', 'disconnect']);
  expect(messages().filter(([role]) => role === 'agent')).toEqual([]);
});

it.each([true, false])('initializes without casting and surfaces a failed objective (inline: %s)', async (inline) => {
  swarm.mockRejectedValue(new Error('Verification did not pass'));
  await start();
  submit(inline ? '/init Verify the fix' : '/init');
  const team = join(root, '.squad', 'team.md');
  await vi.waitFor(() => expect(existsSync(team) && isSwarmRoster(readFileSync(team, 'utf8'))).toBe(true), { timeout: 5000 });
  if (!inline) {
    await vi.waitFor(() => {
      expect(frame()).toContain('Your swarm is ready');
      expect(frame()).toMatch(/(?:lm|lemmings)>\s*▌/);
    }, { timeout: 5000 });
    expect(swarm).not.toHaveBeenCalled();
    ui!.stdin.write('Verify the fix');
    await vi.waitFor(() => expect(frame()).toContain('Verify the fix▌'), { timeout: 5000 });
    ui!.stdin.write('\r');
  }
  // team.md is created before the rest of the real scaffold is written. Wait
  // for dispatch itself instead of treating a roster on disk as readiness.
  await vi.waitFor(() => expect(swarm).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  await vi.waitFor(() => expect(messages()).toContainEqual(['system', '⚠ Lemmings failed: Verification did not pass']), { timeout: 5_000 });
  expect(swarm.mock.calls.map(([objective]) => objective)).toEqual(['Verify the fix']);
  expect(client.createSession).not.toHaveBeenCalled();
  expect(messages().some(([role]) => role === 'agent')).toBe(false);
});

it('keeps explicit specialist rosters and --roles on the original shell paths', async () => {
  const sendAndWait = vi.fn(async () => ({ data: { content: 'specialist reply' } }));
  client.createSession.mockResolvedValue({ sendAndWait, on: vi.fn(), off: vi.fn(), close: vi.fn() });
  await start();
  submit('/init --roles Set up a team');
  await vi.waitFor(() => expect(frame()).toContain('Could not parse a team proposal'));
  expect(client.createSession.mock.calls[0]?.[0].systemMessage.content).toContain('Init Mode');
  await stop();

  roster(false);
  await start();
  submit('@Ada confirm this');
  await vi.waitFor(() => expect(messages()).toContainEqual(['agent', 'specialist reply']));
  expect(sendAndWait).toHaveBeenCalledWith({ prompt: 'confirm this' }, expect.any(Number));
  expect(swarm).not.toHaveBeenCalled();
});
