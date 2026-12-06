# Your Team

Squad defaults to shared Super Agents. Every working and support peer receives the
full identical `.squad/shared-instructions.md` baseline materialized from
`SUPER_AGENT_CHARTER`. Names are addresses; expertise and prior experience are
assignment context, not permanent jobs or capability exclusions.

## Try This

```text
Set up shared peers for this project
Fenster, investigate the login failure within these file scopes
Give an independent non-author the verification assignment
```

## How It Works

Fresh `lemmings init` creates shared peers and a marked roster. The standalone
`<!-- squad:super-agent-swarm:v1 -->` marker selects shared semantics. Existing
unmarked role teams retain their charters on upgrade or re-init; explicit `--roles`
setup remains supported. See [Team Setup](../features/team-setup.md) for migration.

### What Gets Created

```text
.squad/
├── team.md                 # Mode, stable addresses and experience
├── shared-instructions.md  # Materialized SUPER_AGENT_CHARTER
├── routing.md              # Temporary assignment rules
├── agents/{name}/charter.md # Address, experience and assignment metadata
├── skills/                 # Shared team-earned procedures
└── config.json             # Existing backend and supported configuration
```

Historical records are preserved, not recreated as onboarding or completion evidence.

### Default Team Composition

Fresh peers are general-purpose; existing named IDs and support handles stay stable
on explicit migration. Coordination, Scribe decision curation, Ralph monitoring,
RAI review and verification are temporary assignments available to any peer.
No deferred onboarding limits assignment eligibility.

## Human Team Members

Humans can be listed for design, security, product or other approval responsibilities.
They are not spawned as agents. Human sign-off remains a real gate; agents cannot
answer or approve on their behalf without authority.
See [Human members](../features/human-team-members.md).

## Work Routing

Select one accountable owner per concrete task using objective, availability,
evidence and scoped authority. Labels identify assignments. Prior expertise may
help selection, but any peer can handle implementation, testing, documentation or
investigation. Coordinate edit claims before taking over another peer's work.

### Multi-Agent Work

Split only independently deliverable outcomes. Exchange evidence directly when the
host supports messages, otherwise relay through actual handles. Do not launch
speculative downstream work. Model, effort and context configuration may differ
explicitly; none creates permanent domain ceilings.

## Reviewer Protocol

An independent non-author verifies material results. Equal capabilities never allow
self-approval. Rejection locks original authors out of that artifact's revision
cycle, including implementation, advice and pairing. The rejecting reviewer cannot
implement the immediate revision; another peer revises and obtains independent rereview.

### Lockout Details

Lockout is artifact-scoped, not a ban on all unrelated work. Preserve applicable
runtime/project gates. Do not claim a persisted lockout or an unlock happened
unless the actual governed mechanism performed it.

### Reviewer Authority

Review is temporary responsibility. Any eligible non-author peer can review within
authorized scope. Findings identify the artifact, violated requirement, reproducible
evidence and clearing condition. Human approval gates remain binding.

### Deadlock Handling

If no independent eligible revision/review peer or evidence is available, report the
concrete blocker and remaining options; do not bypass lockout.

## Ceremonies

Facilitation is temporary assignment. Use applicable project ceremony configuration
without widening scope or requiring a standing Lead. Read-only investigations and
plan-only requests can finish with evidence and no files, issues, decisions, logs
or background mutations. A retrospective does not inherently authorize issues or logs.

## Response Modes

| Mode | Use |
|------|-----|
| Direct | Evidence-backed facts and status without spawning |
| Lightweight | One bounded task with the full common baseline |
| Standard | One outcome with relevant source and contract context |
| Full | Bounded independent work with disjoint edit claims |

## Customizing After Init

Change temporary assignment/focus rather than permanent capability exclusions.
Preserve names, experience, histories and intentional local skills. Legacy role
edits apply only to explicit `--roles` / unmarked teams. Managed scaffolding sources
live in `.squad-templates/`; generated mirrors are not independently maintained.

## Planning your team

Choose an objective, edit scopes, permissions, budget, verification criteria and
actual host capabilities. Shared setup does not require deciding permanent domains.
Existing-team migration is explicit; ordinary upgrade is not permission to recast.

## Agent anatomy

Working peers have metadata charters referencing the identical common contract.
`@copilot` is external asynchronous GitHub execution through issue assignment,
not a synchronous local peer or participant in local messaging. Retired agents and
historical casting records remain evidence, not active routing authority.

## Cross-agent context

Project skills merge `.squad` > `.github` > `.copilot` > `.claude` > `.agents`,
normalized case-insensitive name deduplication and non-reparse one-level traversal.
Any peer can use applicable procedures. Read historical experience as evidence;
it cannot restore exclusions or change permissions.

## Hiring an agent

Use the authorized installed setup/casting mechanism. Preserve stable IDs and commit
registry/history updates atomically through `commitCastingRegistryPair`, never by
editing an individual pair member. A new shared peer gets the common baseline,
not a new exclusive domain contract.

## See Also

- [Architecture](./architecture.md)
- [Work Routing](../features/routing.md)
- [Skills](../features/skills.md)
- [Cross-client setup](../scenarios/using-squad-across-clients.md)
