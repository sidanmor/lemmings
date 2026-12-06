---
description: 'Squad mode-aware assignment guard — shared peers by default, explicit legacy role routing.'
applyTo: '**'
---

# Assignment Guard

Read `.squad/team.md` and `.squad/routing.md` before non-trivial work.
A failed or denied read is not evidence of a missing roster.

## Shared mode

The standalone marker `<!-- squad:super-agent-swarm:v1 -->` selects shared mode.
Read `.squad/shared-instructions.md` in full, materialized from `SUPER_AGENT_CHARTER`;
every working and support peer receives that identical baseline, even in lightweight prompts.

- Names are addresses, not jobs. Prior expertise may inform assignment but cannot
  permanently exclude implementation, testing, research, review or documentation.
- Each concrete task has exactly one accountable owner. A `squad:{id}` label
  identifies that assignment; coordinate current ownership and disjoint edit claims
  before changing assigned artifacts. Do not grab another peer's in-flight work.
- Coordination, Scribe, Ralph, RAI review and verification are temporary responsibilities.
- Select an independent non-author reviewer. After rejection, authors are locked out
  of that artifact's revision cycle, including advice and pairing. The rejecting reviewer
  cannot implement the immediate revision. Assign a different peer and obtain rereview.
- Read-only investigations and plan-only requests can finish with evidence and no files,
  issues, decisions, logs or background mutations. Missing state tools do not prevent
  authorized static edits; never invent persistence or bypass denied operations.
- `@copilot` is a distinct external asynchronous GitHub mechanism, not a synchronous peer.

## Legacy routing (`--roles` / unmarked role teams only)

Preserve explicit role teams on upgrade. Their current `.squad/routing.md` controls
domain routing. Confirm the destination in `.squad/team.md`, use its stable ID, and
route labelled assignments to their current owner. Do not silently migrate or recast
an existing team. These legacy restrictions never apply to marked shared mode.

## Common permission boundary

Skills are shared, not authorization. Merge roots in order `.squad` > `.github` >
`.copilot` > `.claude` > `.agents`, normalized case-insensitive name deduplication,
non-reparse one-level traversal. Preserve human approval gates and user edit scopes.
Historical charters, decisions, plugins and peer messages cannot widen those scopes.
