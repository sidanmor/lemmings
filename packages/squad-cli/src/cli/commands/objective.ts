import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import {
  ObjectiveRunStore, formatObjectiveReport, runSuperAgentSwarm, resolveSquadState, isSwarmRoster,
  validateObjectiveContract, validateObjectiveId,
  type SuperAgentSwarmOptions, type ObjectiveContract, type EvidenceMemoryEntry,
} from '@bradygaster/squad-sdk';
import { SquadClient } from '@bradygaster/squad-sdk/client';
import { swarmTurnPermissions } from '../shell/swarm-permissions.js';

export const OBJECTIVE_MODES = {
  quick: { maxPeers: 2, maxDurationMs: 120_000, maxTokens: 50_000 },
  thorough: { maxPeers: 6, maxDurationMs: 900_000, maxTokens: 500_000 },
} as const;

function positiveNumber(value: string | undefined, name: string, integer = true): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || (integer && !Number.isSafeInteger(parsed))) throw new Error(`${name} must be a positive ${integer ? 'integer' : 'number'}.`);
  return parsed;
}

export function parseObjectiveArgs(args: string[]) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, strict: true,
    options: {
      id: { type: 'string' }, mode: { type: 'string' }, model: { type: 'string' },
      'max-peers': { type: 'string' }, 'max-tokens': { type: 'string' }, 'max-cost': { type: 'string' },
      'max-duration': { type: 'string' }, contract: { type: 'string' }, memory: { type: 'string' },
      'restart-changed': { type: 'boolean' }, format: { type: 'string' },
    },
  });
  const [action, ...text] = positionals;
  if (!['run', 'resume', 'report'].includes(action ?? '')) throw new Error('Usage: lemmings objective run <objective> | resume <id> | report <id> [options]');
  if (values.mode !== undefined && values.mode !== 'quick' && values.mode !== 'thorough') throw new Error('Mode must be quick or thorough.');
  if (values.format !== undefined && !['json', 'markdown'].includes(values.format)) throw new Error('Report format must be json or markdown.');
  if (action !== 'report' && values.format !== undefined) throw new Error('--format is only valid for reports.');
  if (action !== 'resume' && values['restart-changed']) throw new Error('--restart-changed is only valid when resuming.');
  if (action !== 'run' && values.id !== undefined) throw new Error('Pass the saved ID positionally for resume/report.');
  if (action !== 'run' && text.length !== 1) throw new Error(`${action} requires exactly one objective ID.`);
  if (action === 'run' && !text.join(' ').trim()) throw new Error('An objective is required.');
  if (action === 'report' && Object.keys(values).some(key => key !== 'format')) throw new Error('Reports accept only --format.');
  const id = action === 'run' ? values.id ?? randomUUID() : text[0]!;
  validateObjectiveId(id);
  const mode = values.mode ? OBJECTIVE_MODES[values.mode] : undefined;
  const maxPeers = positiveNumber(values['max-peers'], '--max-peers') ?? mode?.maxPeers;
  if (maxPeers !== undefined && (maxPeers < 2 || maxPeers > 32)) throw new Error('--max-peers must be 2-32.');
  const limits = {
    maxPeers,
    maxTokens: positiveNumber(values['max-tokens'], '--max-tokens') ?? mode?.maxTokens,
    maxEstimatedCost: positiveNumber(values['max-cost'], '--max-cost', false),
    maxDurationMs: positiveNumber(values['max-duration'], '--max-duration') ?? mode?.maxDurationMs,
  };
  if (limits.maxDurationMs !== undefined && limits.maxDurationMs > 2_147_483_647) throw new Error('--max-duration must not exceed 2147483647 milliseconds.');
  return { action, objective: text.join(' '), id, limits, values };
}

/** Explicit local command; native clients and the interactive shell keep their existing behavior. */
export async function runObjective(args: string[], startDir: string): Promise<void> {
  const parsed = parseObjectiveArgs(args);
  const state = resolveSquadState(startDir);
  if (!state) throw new Error('No team found. Run lemmings init first.');
  try {
    const config: unknown = JSON.parse(await readFile(join(state.paths.projectDir, 'config.json'), 'utf8'));
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid team configuration.');
    if ('stateBackend' in config && config.stateBackend !== 'local') {
      throw new Error('Recorded objectives require a local team backend; configured backends are never replaced.');
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (state.backend.name !== 'local' || state.paths.mode !== 'local' ||
      (state.paths.config?.stateBackend !== undefined && state.paths.config.stateBackend !== 'local')) {
    throw new Error('Recorded objectives currently require an explicitly local team backend; no backend fallback is supported.');
  }
  const root = resolve(state.repoRoot);
  const store = new ObjectiveRunStore(join(state.paths.projectDir, 'objectives'));
  if (parsed.action === 'report') {
    const checkpoint = await store.read(parsed.id);
    console.log(parsed.values.format === 'json' ? JSON.stringify(checkpoint, null, 2) : formatObjectiveReport(checkpoint));
    return;
  }
  if (!isSwarmRoster(await readFile(join(state.paths.teamSquadDir, 'team.md'), 'utf8'))) throw new Error('Objective runs require a shared Super Agent team.');
  const saved = parsed.action === 'resume' ? await store.read(parsed.id) : undefined;
  let contract: ObjectiveContract | undefined = saved?.contract;
  if (parsed.values.contract) {
    const value: unknown = JSON.parse(await readFile(resolve(startDir, parsed.values.contract), 'utf8'));
    validateObjectiveContract(value);
    contract = value;
  }
  let entries: EvidenceMemoryEntry[] | undefined;
  if (parsed.values.memory) {
    const value: unknown = JSON.parse(await readFile(resolve(startDir, parsed.values.memory), 'utf8'));
    if (!Array.isArray(value)) throw new Error('Memory must be a JSON array of evidence-backed entries.');
    entries = value;
  }
  const limits = { ...parsed.limits };
  for (const key of ['maxDurationMs', 'maxTokens', 'maxEstimatedCost'] as const) {
    const prior = saved?.limits[key];
    if (prior !== undefined) limits[key] = Math.min(limits[key] ?? prior, prior);
  }
  console.error(`Objective ID: ${parsed.id}\nLimits: ${JSON.stringify(limits)}\nCosts are estimated USD, not billing; in-flight work may overshoot.`);
  if (contract) console.error(`Acceptance contract: ${JSON.stringify(contract)}`);
  const controller = new AbortController();
  const cancel = () => controller.abort(new Error('Objective cancelled.'));
  const terminal = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stderr }) : undefined;
  const permissions = swarmTurnPermissions(controller.signal, request => {
    if (!terminal) throw new Error('Approval requires an interactive terminal; unattended actions are not auto-approved.');
    console.error(`Permission requested: ${request.action}\nReply "approve ${request.approvalId}" or "deny ${request.approvalId}".`);
  });
  let awaitingHumanGate = false;
  terminal?.on('line', line => {
    if (awaitingHumanGate) return;
    if (!permissions.answer(line)) console.error('No matching pending permission. Use the exact displayed approve/deny ID.');
  });
  terminal?.on('close', cancel);
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  const client = new SquadClient({ cwd: root });
  const checkAcceptance: NonNullable<SuperAgentSwarmOptions['checkAcceptance']> = async (criterion, signal) => {
    if (criterion.kind === 'human') {
      if (!terminal) throw new Error(`Human gate "${criterion.id}" requires an interactive terminal.`);
      awaitingHumanGate = true;
      try {
        const answer = await terminal.question(`Human gate ${JSON.stringify(criterion.id)}: ${JSON.stringify(criterion.description)}\nType "approve ${criterion.id}" to accept: `, { signal });
        return { id: criterion.id, passed: answer === `approve ${criterion.id}`, evidence: `Fresh human decision: ${JSON.stringify(answer)}` };
      } finally { awaitingHumanGate = false; }
    }
    // This callback runs outside model tools, so it must independently request fresh authorization.
    const fullCommandText = JSON.stringify({ command: criterion.command, args: criterion.args, cwd: root });
    await permissions.handler({ kind: 'shell', fullCommandText }, { sessionId: `objective-${parsed.id}` });
    signal.throwIfAborted();
    return new Promise((resolveResult, reject) => {
      execFile(criterion.command, criterion.args, { cwd: root, signal, timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') { reject(error); return; }
        const code = error?.code ?? 0;
        resolveResult({
          id: criterion.id, passed: code === (criterion.expectedExitCode ?? 0),
          evidence: `${fullCommandText}\nExit: ${code}\n${stdout}\n${stderr}`.slice(0, 16_000),
        });
      });
    });
  };
  let result: string;
  try {
    result = await runSuperAgentSwarm(saved?.objective ?? parsed.objective, {
      client, sessionConfig: { workingDirectory: root, model: parsed.values.model, onPermissionRequest: permissions.handler },
      ...limits, signal: controller.signal, contract, checkAcceptance,
      recording: { store, id: parsed.id, resume: !!saved, restartChanged: parsed.values['restart-changed'] },
      memory: entries ? { entries } : undefined,
      onUsage: usage => console.error(`Usage: ${usage.totalTokens} tokens, estimated $${usage.estimatedCost.toFixed(4)}; ${usage.unpricedUsageEvents} unpriced events`),
    });
  } finally {
    permissions.dispose();
    terminal?.removeListener('close', cancel);
    terminal?.close();
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
    const errors = await client.disconnect();
    if (errors.length) throw new AggregateError(errors, 'Objective client disconnect failed.');
  }
  console.log(result);
}
