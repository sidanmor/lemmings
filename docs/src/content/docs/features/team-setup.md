# Team Setup & Init Mode

## How Init Works

After installing or linking the supported fork CLI, run:

```bash
lemmings init
```

Fresh local setup defaults to shared Super Agents. The roster contains the standalone
`<!-- squad:super-agent-swarm:v1 -->` marker. Every working/support prompt includes
the full identical `.squad/shared-instructions.md` baseline materialized from
`packages/squad-sdk/src/coordinator/swarm.ts` `SUPER_AGENT_CHARTER`.

Setup alone does not authorize executing a saved objective. A denied read is not
absence; never create a local replacement for an unavailable linked team.

### File Structure Created

```text
.squad/
├── team.md                 # Mode and stable addresses
├── shared-instructions.md  # Materialized common baseline
├── routing.md              # Assignment rules
├── agents/{name}/charter.md # Experience and assignment metadata
└── config.json             # Backend and supported configuration
```

## Existing-team migration

With a CLI build that includes shared migration, explicitly opt an existing local
team into the common contract:

```bash
lemmings upgrade --shared-agents --dry-run
lemmings upgrade --shared-agents
```

Review the preview before applying. This is explicit migration, not ordinary
upgrade or re-init. Preserve stable IDs, experience, history, casting records and
intentional custom skills. Linked/external or non-local state must be resolved at
its authoritative root; do not replace it with local state. Required decision
supersession uses the configured governed mechanism, not a wholesale history rewrite.
Restart the host to load refreshed projections after migration.

## Customizing During Init

Shared setup does not require permanent roles. Choose the objective, edit scopes,
budget, success criteria and applicable human review gates. Names are addresses;
experience may inform assignment but never excludes other technical work.

## Customizing After Init

Assign one accountable owner per concrete task and coordinate disjoint edit claims.
Coordination, Scribe, Ralph, RAI review and verification are temporary responsibilities.
All peers can use applicable project skills. Model, effort and context configuration
may differ explicitly; none imposes permanent domain ceilings.

## Default Team Composition

Fresh peers are interchangeable. Existing stable names and support handles persist
on migration. No deferred onboarding blocks work. `@copilot` remains a distinct
external asynchronous GitHub mechanism, not a synchronous local peer.

## Legacy role setup (`--roles`)

```bash
lemmings init --roles
```

This explicit alternate mode retains role proposals, casting and confirmation.
Unmarked existing role teams retain their configured charters on ordinary upgrade.
Role-specific ownership/support restrictions never apply to marked shared mode.

## Upgrade vs. Init

| Command | Use |
|---------|-----|
| `lemmings init` | Fresh shared setup; preserve existing configured teams |
| `lemmings init --roles` | Explicit legacy role setup |
| `lemmings upgrade --dry-run` | Preview managed scaffolding refresh |
| `lemmings upgrade --shared-agents --dry-run` | Preview explicit existing-local-team migration |

`.squad-templates/` is this repository's managed source; root/package templates and
host/plugin mirrors are generated, not independent policy. Do not overwrite local
customizations by editing generated mirrors.

## Review and completion

An independent non-author verifies material work. Rejected artifact authors cannot
revise, advise or pair; the rejecting reviewer cannot implement the immediate revision.
Reassign and obtain independent rereview. Equal capabilities never widen permissions.

Read-only investigations and plan-only requests can finish with evidence and no files,
issues, decisions, logs or background mutations. No fabricated persistence is required.
