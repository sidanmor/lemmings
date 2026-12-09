/**
 * Bridge outage with a non-local state backend (#2487 scenarios).
 *
 * Seen live: with `"stateBackend": "two-layer"` and the squad_state server unable to start, the Claude
 * coordinator wrote the decision straight into .squad/decisions.md, which that backend does not read.
 * The digest now tells it to check config.json and stop instead.
 */
import { describe, it, expect } from 'vitest';
import { CLIENT_IDS, buildCoordinatorInstructions } from '../packages/squad-sdk/src/client/adapters/index.js';

describe('coordinator: squad_state unavailable', () => {
  it.each(CLIENT_IDS.filter((id) => id !== 'copilot'))('%s: checks the configured backend and stops instead of writing state files', (id) => {
    const t = buildCoordinatorInstructions(id, '.team');
    expect(t).toMatch(/If tools are missing, fail to start or error, Read `\.team\/config\.json`/);
    expect(t).toContain('non-`local` `stateBackend`');
    expect(t).toContain('stop and name that backend, NEVER write decisions/inbox/state files as a workaround');
    expect(t).toContain('`lemmings doctor`');
  });
});
