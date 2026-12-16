import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { runSuperAgentSwarm, type SuperAgentSwarmOptions } from '@bradygaster/squad-sdk';
import { SquadClient } from '@bradygaster/squad-sdk/client';
import { swarmTurnPermissions } from '../shell/swarm-permissions.js';

export type ObjectiveExecution = Omit<SuperAgentSwarmOptions, 'client' | 'sessionConfig' | 'signal' | 'checkAcceptance'> & {
  root?: string;
  model?: string;
  readOnly?: boolean;
};

export interface ObjectiveRuntime {
  signal: AbortSignal;
  approve: (digest: string, preview: string) => Promise<boolean>;
  authorize: (command: { command: string; args: string[]; cwd: string }) => Promise<void>;
  execute: (objective: string, options: ObjectiveExecution) => Promise<string>;
}

/** Each objective owns its permission queue; standalone commands get independent authorization. */
export async function withObjectiveRuntime<T>(root: string, action: (runtime: ObjectiveRuntime) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort(new Error('Objective cancelled.'));
  const terminal = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stderr }) : undefined;
  const queues = new Set<ReturnType<typeof swarmTurnPermissions>>();
  const withPermissions = async <T>(action: (permissions: ReturnType<typeof swarmTurnPermissions>) => Promise<T>): Promise<T> => {
    const permissions = swarmTurnPermissions(controller.signal, request => {
      if (!terminal) throw new Error('Approval requires an interactive terminal; unattended actions are not auto-approved.');
      console.error(`Permission requested: ${request.action}\nReply "approve ${request.approvalId}" or "deny ${request.approvalId}".`);
    });
    queues.add(permissions);
    try { return await action(permissions); }
    finally { queues.delete(permissions); permissions.dispose(); }
  };
  let awaitingHumanGate = false;
  const approve = async (id: string, preview: string, executionSignal = controller.signal) => {
    if (!terminal) throw new Error('Human approval requires an interactive terminal.');
    const signal = AbortSignal.any([controller.signal, executionSignal]);
    signal.throwIfAborted();
    console.error(preview);
    awaitingHumanGate = true;
    try {
      return await terminal.question(`Type ${JSON.stringify(`approve ${id}`)} to accept: `, { signal }) === `approve ${id}`;
    } finally { awaitingHumanGate = false; }
  };
  terminal?.on('line', line => {
    if (!awaitingHumanGate && ![...queues].some(permissions => permissions.answer(line))) console.error('No matching pending permission. Use the exact displayed approve/deny ID.');
  });
  terminal?.on('close', cancel);
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  const client = new SquadClient({ cwd: root });
  const authorize: ObjectiveRuntime['authorize'] = command => withPermissions(async permissions => {
    await permissions.handler({ kind: 'shell', fullCommandText: JSON.stringify(command) }, { sessionId: 'objective-command' });
    controller.signal.throwIfAborted();
  });
  try {
    return await action({
      signal: controller.signal, approve, authorize,
      execute: async (objective, { root: workingDirectory = root, model, readOnly, ...options }) => withPermissions(async permissions => {
        const checkAcceptance: NonNullable<SuperAgentSwarmOptions['checkAcceptance']> = async (criterion, signal) => {
          if (criterion.kind === 'human') {
            const passed = await approve(criterion.id, `Human gate: ${JSON.stringify(criterion.description)}`, signal);
            return { id: criterion.id, passed, evidence: `Fresh human decision: ${passed ? 'approved' : 'not approved'}` };
          }
          const command = { command: criterion.command, args: criterion.args, cwd: workingDirectory };
          await permissions.handler({ kind: 'shell', fullCommandText: JSON.stringify(command) }, { sessionId: 'objective-command' });
          signal.throwIfAborted();
          return new Promise((resolveResult, reject) => {
            execFile(criterion.command, criterion.args, { cwd: workingDirectory, signal, timeout: 120_000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
              if (error && typeof error.code !== 'number') { reject(error); return; }
              const code = error?.code ?? 0;
              resolveResult({
                id: criterion.id, passed: code === (criterion.expectedExitCode ?? 0),
                evidence: `${JSON.stringify(command)}\nExit: ${code}\n${stdout}\n${stderr}`.slice(0, 16_000),
              });
            });
          });
        };
        return await runSuperAgentSwarm(objective, {
          ...options, client, signal: controller.signal, checkAcceptance,
          sessionConfig: {
            workingDirectory, model,
            ...(readOnly ? { availableTools: [] } : {}),
            onPermissionRequest: readOnly
              ? async () => { throw new Error('This proposal/comparison session cannot execute tools or modify files.'); }
              : permissions.handler,
          },
        });
      }),
    });
  } finally {
    for (const permissions of queues) permissions.dispose();
    terminal?.removeListener('close', cancel);
    terminal?.close();
    process.removeListener('SIGINT', cancel);
    process.removeListener('SIGTERM', cancel);
    const errors = await client.disconnect();
    if (errors.length) throw new AggregateError(errors, 'Objective client disconnect failed.');
  }
}
