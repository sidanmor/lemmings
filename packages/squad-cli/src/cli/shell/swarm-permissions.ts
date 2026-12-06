import { randomUUID } from 'node:crypto';
import { TurnApprovals, redactText, type HarnessApprovalRequest } from '@bradygaster/squad-sdk/backend';
import type { SquadPermissionHandler } from '@bradygaster/squad-sdk/adapter';

/** One hash-bound queue for an objective, shared across all of its peer sessions. */
export function swarmTurnPermissions(signal: AbortSignal, offer: (request: HarnessApprovalRequest) => void) {
  let pending: HarnessApprovalRequest | undefined;
  const approvals = new TurnApprovals(1, request => {
    pending = request;
    try { offer(request); }
    catch (error) {
      approvals.close(`Permission presentation failed: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }, () => {}, () => {});
  const close = () => { pending = undefined; approvals.close('Objective ended or cancelled'); };
  signal.addEventListener('abort', close, { once: true });
  if (signal.aborted) close();
  const handler: SquadPermissionHandler = async (request, invocation) => {
    const detail = request.fullCommandText ?? request.fileName ?? request.path ?? request.url ?? request.toolName;
    const target = request.kind === 'shell' ? request.fullCommandText : detail;
    if (typeof target !== 'string' || !target.trim() || redactText(target) !== target) {
      close();
      throw new Error('Permission denied: action target cannot be displayed completely without exposing credentials');
    }
    // Show the complete target; terminal and invisible formatting controls remain literal data.
    const rendered = JSON.stringify(target).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
      character => character.split('').map(unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join(''));
    const action = `${request.kind}: ${rendered}`;
    const outcome = await approvals.request(randomUUID(), action, { request, invocation });
    if (!outcome.approved) throw new Error(`Permission denied: ${outcome.reason}`);
    return { kind: 'approve-once' };
  };
  return {
    handler,
    answer(text: string): boolean {
      if (!pending) return false;
      const match = /^(approve|deny)\s+(\S+)$/i.exec(text.trim());
      if (!match || match[2] !== pending.approvalId) return false;
      const request = pending;
      pending = undefined;
      approvals.respond({ approvalId: request.approvalId, hash: request.hash,
        decision: match[1]!.toLowerCase() === 'approve' ? 'approve' : 'deny' });
      return true;
    },
    dispose() { close(); signal.removeEventListener('abort', close); },
  };
}
