import fs from 'node:fs';
import path from 'node:path';
import { clearResolveSquadCache, resolveSquadPaths } from '../resolution.js';
import { isSwarmRoster, SUPER_AGENT_CHARTER, SWARM_ROSTER_MARKER } from '../coordinator/swarm.js';
import { parseRoster } from '../ralph/triage.js';

const MATERIALIZED_CHARTER_HEADER = '<!-- Materialized from packages/squad-sdk/src/coordinator/swarm.ts SUPER_AGENT_CHARTER. Do not maintain a competing contract. -->';

/**
 * Explicit opt-in only. Identity, custom charters, casting, skills and state are
 * retained byte-for-byte; the roster marker changes their instruction semantics.
 * Nonlocal teams must be migrated at their authoritative root, not a projection.
 */
export function migrateTeamToShared(root: string, options: { dryRun?: boolean } = {}): { changed: boolean; files: string[] } {
  const configFile = path.resolve(root, '.squad', 'config.json');
  if (fs.existsSync(configFile)) {
    if (fs.lstatSync(configFile).isSymbolicLink()) throw new Error('Shared migration refuses linked configuration.');
    const config: unknown = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid team configuration.');
    const values = config as Record<string, unknown>;
    for (const field of ['teamRoot', 'stateBackend', 'stateLocation']) {
      if (values[field] !== undefined && typeof values[field] !== 'string') throw new Error(`Invalid team configuration field: ${field}`);
    }
    if ((values.teamRoot && values.teamRoot !== '.') || (values.stateBackend && values.stateBackend !== 'local') ||
        (values.stateLocation && values.stateLocation !== 'local')) throw new Error('Shared migration requires local team and state configuration.');
  }
  const paths = resolveSquadPaths(root);
  const squad = path.resolve(root, '.squad');
  if (!paths || paths.mode !== 'local' || paths.isLegacy ||
      path.resolve(paths.projectDir) !== squad ||
      paths.config?.stateLocation === 'external' ||
      (paths.config?.stateBackend && paths.config.stateBackend !== 'local')) {
    throw new Error('Shared migration requires an existing local .squad team with a local state backend; resolve linked/external state at its authoritative root first.');
  }
  const team = path.join(squad, 'team.md');
  for (const file of [squad, team]) {
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Shared migration refuses linked/reparse team paths.');
  }
  const original = fs.readFileSync(team, 'utf8');
  if (!parseRoster(original).length) throw new Error('Shared migration requires a nonempty existing roster.');
  const shared = path.join(squad, 'shared-instructions.md');
  const hasShared = fs.existsSync(shared);
  if (hasShared) {
    if (fs.lstatSync(shared).isSymbolicLink()) {
      throw new Error('Shared instructions contain linked or custom content; refusing to overwrite it.');
    }
    const content = fs.readFileSync(shared, 'utf8').replace(/\r\n/g, '\n').trim();
    const canonical = SUPER_AGENT_CHARTER.trim();
    if (content !== canonical && content !== `${MATERIALIZED_CHARTER_HEADER}\n\n${canonical}`) {
      throw new Error('Shared instructions contain linked or custom content; refusing to overwrite it.');
    }
  }
  const marked = isSwarmRoster(original);
  const files = [...(hasShared ? [] : [shared]), ...(marked ? [] : [team])];
  if (!files.length) return { changed: false, files: [] };
  if (!options.dryRun) {
    // Materialize the baseline first; the final marker write is the semantic switch.
    if (fs.readFileSync(team, 'utf8') !== original) throw new Error('Team changed during migration; refusing concurrent overwrite.');
    if (!hasShared) fs.writeFileSync(shared, SUPER_AGENT_CHARTER, { encoding: 'utf8', flag: 'wx' });
    if (fs.readFileSync(team, 'utf8') !== original) throw new Error('Team changed during migration; refusing concurrent overwrite.');
    if (!marked) fs.writeFileSync(team, `${SWARM_ROSTER_MARKER}\n\n${original}`, 'utf8');
    clearResolveSquadCache();
  }
  return { changed: true, files };
}
