# Spawn Reference

## Mode and authority

Resolve `TEAM_ROOT`, roster mode and configured `STATE_BACKEND` first. A failed or
denied read is not absence. Marked shared mode uses the full identical
`.squad/shared-instructions.md` materialized from `SUPER_AGENT_CHARTER` for every
working/support peer, including lightweight tasks. Names are addresses, not jobs.
Coordination, Scribe, Ralph, RAI review and verification are temporary assignments.

Use the actual host dispatch tool and returned handle; do not simulate execution
or messages. Reuse idle peers and account for every spawn under scheduler/user
limits. Do not recursively launch agents outside that scheduler. An unavailable
or denied operation is reported, never bypassed via another mechanism.

## Shared spawn template

```text
ADDRESS: {stable name}
SHARED BASELINE:
{full .squad/shared-instructions.md contents materialized from SUPER_AGENT_CHARTER}
EXPERIENCE: {optional prior context, not permanent restrictions}
TEMPORARY ASSIGNMENT: {objective and concrete deliverable}
ACCOUNTABLE OWNER: {one owner for this concrete task}
EDIT AUTHORITY: {exact scope, exclusions and other peers' claims}
TEAM_ROOT: {resolved root}
STATE_BACKEND: {configured backend}
CURRENT_DATETIME: {resolved literal timestamp}
REQUESTER: {requester}
PEERS: {actual handles and assignments}
INPUTS: {source evidence and applicable project skills}
SUCCESS CRITERIA: {observable checks and applicable project/human gates}
ESCALATION: {bounded handback on denial, uncertainty, exhausted budget or no progress}
```

For a shared worktree, do not switch branches, stash, clean, reset or restore another
peer's files. A separate worktree is created only when authorized. Commit, push,
tracker changes and PR creation require task authority; they are not spawn defaults.

Select supported model, effort and context from explicit/saved configuration, never
from permanent domain ceilings. Host feature limits remain actual limits.

## Skills

Merge `.squad` > `.github` > `.copilot` > `.claude` > `.agents` project roots.
Normalize names (NFC, whitespace/zero-width trimming), deduplicate case-insensitively
and attach the highest-precedence applicable skill. Scan one level only and skip
all symlinks and reparse points. Do not modify external host/plugin skill catalogs.

## Evidence, review and completion

Read-only investigations and plan-only requests can finish with evidence and no files,
issues, decisions, logs or background mutations. No post-work write or Scribe spawn
is necessary. Existing history may inform the task but never restores exclusions.

An independent non-author verifies material results. After rejection, authors are
locked out of that artifact's revision cycle, including advice and pairing. The
rejecting reviewer cannot implement the immediate revision; assign another peer and
obtain independent rereview. Preserve human sign-off and project gates.

## State and curation

Use configured governed tools for required decision acceptance/supersession. Local
state permits scoped filesystem operations; non-local mutable state requires the
runtime bridge. Missing required tools are a reported limitation, not authority to
switch backends or invent persistence. Authorized static work can continue.

For an accepted decision-curation assignment, list/read the configured inbox, merge
only accepted entries, demote nested headings preserving fences, deduplicate exact
entries, and verify every entry before deleting its inbox source. Atomic uniqueness
uses `squad_state_create_if_absent` when available; conflict is not permission to
overwrite and uncertain outcomes must be reported.

## Legacy role prompts (`--roles` / unmarked role teams only)

Preserve configured legacy charters and routing; inline the assigned member's charter
and relevant project evidence. Its role boundaries do not apply to marked shared
mode. Legacy support identities remain compatible, without widening permissions or
waiving independent review. Use the appropriate host's actual tool schema, not
invented task parameters.
