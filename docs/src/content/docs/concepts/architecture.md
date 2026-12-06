# Architecture

Squad defaults to interchangeable Super Agents working on one shared objective.
The standalone `<!-- squad:super-agent-swarm:v1 -->` roster marker selects this mode.
Existing unmarked role teams remain supported; ordinary upgrade does not recast them.

## System diagram

```text
User objective and permissions
    ↓
Temporary coordination assignment
    ↓
Available peers claim bounded tasks and disjoint edit scopes
    ↓
Evidence exchange and independently investigated alternatives
    ↓
Independent non-author verification and applicable human gates
    ↓
One response: results, evidence, disagreements and remaining gaps
```

## Components

### Coordinator

The coordinator tracks one accountable owner per concrete task, actual peer handles,
edit claims and budgets. Coordination is temporary responsibility, not permanent
exclusive capability. Parallelism requires independent work, not speculative fan-out.
No host tool availability is fabricated.

### Agents

Every working and support peer receives the full identical `SUPER_AGENT_CHARTER`
from `packages/squad-sdk/src/coordinator/swarm.ts`. Its readable project copy is
`.squad/shared-instructions.md`, not an independently maintained policy.
Names are addresses; expertise and historical experience inform assignments but
never prohibit implementation, testing, documentation or review in another domain.
Lightweight prompts keep the common baseline.

Peers exchange evidence directly where the host supports messaging; otherwise the
coordinator relays using actual handles. Model, reasoning effort and context
configuration may differ explicitly without creating capability ceilings.

### Memory (.squad/)

Static roster, charters, routing and governance live at the resolved team root.
Mutable state uses the configured backend. Local state permits scoped filesystem
operations; non-local state requires the runtime bridge. Accepted decisions and
supersession use the governed mechanism. Missing tools are reported, not replaced
with invented persistence or backend switching. History is preserved as evidence.

### Routing

`.squad/routing.md` records assignments and optional experience affinities. Shared
mode chooses by objective, availability and scoped authority. A label such as
`squad:{name}` addresses current work, not permanent domain ownership.

### Scribe

Decision curation is temporary assignment. Merge only accepted durable entries,
verify before removing inbox sources, and preserve history. Do not create logs or
decisions simply because agents ran.

### Ralph

Monitoring is temporary assignment. A status request is read-only; persistent
watching or queue mutations need explicit authority. `@copilot` remains external
asynchronous GitHub execution, not a local synchronous peer.

## Review and completion

An independent non-author verifies material results. After rejection, authors are
locked out of that artifact's revision cycle, including advice and pairing. The
rejecting reviewer cannot implement the immediate revision; another peer revises
and obtains independent rereview. Equal capabilities never widen permissions or
allow self-approval.

Read-only investigations and plan-only requests can finish with evidence and no
files, issues, decisions, logs or background mutations.

## Managed sources and legacy teams

`.squad-templates/` is the managed Markdown/skill source. Root/package templates,
coordinator and plugin mirrors are generated after sources agree. Legacy `--roles`
setup retains explicitly configured role teams; their specialist rules do not apply
to a marked shared roster.

## Learn more

- [Your Team](./your-team.md)
- [Work routing](../features/routing.md)
- [Skills](../features/skills.md)
- [Cross-client setup](../scenarios/using-squad-across-clients.md)
