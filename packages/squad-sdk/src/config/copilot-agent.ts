import { dirname, join } from 'node:path';
import type { StorageProvider } from '../storage/storage-provider.js';
import { stripTeamCapabilitiesBlock } from './team-capabilities.js';

export const COPILOT_AGENT_FILE = 'lemmings.agent.md';
export const LEGACY_COPILOT_AGENT_FILE = 'squad.agent.md';
const HEAD = '<!-- SQUAD_COORDINATOR_CANARY_HEAD_b7d2 -->';
const TAIL = '<!-- SQUAD_COORDINATOR_CANARY_a8f3 -->';

/** Recognize our coordinator, not an arbitrary user agent named "squad". */
export function isManagedCopilotAgent(content: string): boolean {
  return content.includes(HEAD) && content.includes(TAIL);
}

/**
 * Validate before changing either discovery entry. A name collision is actionable,
 * not a successful migration. Backups are outside Copilot's *.agent.md discovery.
 */
export function checkCopilotAgentMigration(agentFile: string, storage: StorageProvider): void {
  for (const file of [agentFile, join(dirname(agentFile), LEGACY_COPILOT_AGENT_FILE)]) {
    if (storage.existsSync(file) && !isManagedCopilotAgent(storage.readSync(file) ?? '')) {
      throw new Error(`Copilot agent conflict at ${file}: user-authored or unrecognized file; move it aside before running lemmings upgrade`);
    }
  }
}

/** Preserve every distinct customization; never overwrite a previous backup. */
function backup(file: string, content: string, storage: StorageProvider): void {
  let destination = `${file}.local-backup`;
  for (let suffix = 1; storage.existsSync(destination); suffix++) {
    if (storage.readSync(destination) === content) return;
    destination = `${file}.local-backup.${suffix}`;
  }
  storage.writeSync(destination, content);
  if (storage.readSync(destination) !== content) {
    throw new Error(`Could not verify backup ${destination}; Copilot agent migration aborted`);
  }
}

/** Write the selectable entry, then retire only a recognized, backed-up legacy entry. */
export function writeCopilotAgent(
  agentFile: string,
  content: string,
  storage: StorageProvider,
): void {
  checkCopilotAgentMigration(agentFile, storage);
  const legacy = join(dirname(agentFile), LEGACY_COPILOT_AGENT_FILE);
  const legacyContent = storage.existsSync(legacy) ? storage.readSync(legacy) ?? '' : undefined;
  const existing = storage.existsSync(agentFile) ? storage.readSync(agentFile) ?? '' : undefined;
  if (legacyContent !== undefined) backup(legacy, legacyContent, storage);
  const normalize = (text: string) => text.replace(/\r\n?/g, '\n');
  const withoutGenerated = (text: string) => stripTeamCapabilitiesBlock(normalize(text))
    .replace(/<!-- version: [^>]+ -->/g, '')
    .replace(/- \*\*Version:\*\* \S+/g, '')
    .replace(/`(?:Squad|Lemmings) v[^`]+`/g, '')
    .replace(/(@(?:bradygaster\/squad-cli|sidanmor\/lemmings-cli))@[^\s"'\]]+/g, '$1@X');
  if (existing !== undefined && withoutGenerated(existing) !== withoutGenerated(content)) backup(agentFile, existing, storage);
  storage.mkdirSync(dirname(agentFile), { recursive: true });
  if (existing === undefined || normalize(existing) !== normalize(content)) {
    const eol = existing?.match(/\r\n|\n|\r/)?.[0];
    storage.writeSync(agentFile, eol ? normalize(content).replace(/\n/g, eol) : content);
  }
  if (normalize(storage.readSync(agentFile) ?? '') !== normalize(content)) {
    throw new Error(`Could not verify ${agentFile}; legacy Copilot agent preserved`);
  }
  if (legacyContent !== undefined) storage.deleteSync(legacy);
}
