---
name: "coordinator-source-of-truth"
description: "Distinguish shared behavior, assignment metadata, managed sources and governed state."
allowedTools: []
confidence: high
domain: squad-internals
---

# Source of Truth

## Common policy and composition

`packages/squad-sdk/src/coordinator/swarm.ts` `SUPER_AGENT_CHARTER` is the canonical
shared policy. `.squad/shared-instructions.md` is its materialized project copy, not
a competing contract. Include the full baseline in every working/support prompt,
including lightweight prompts. Charters add only address, experience, model config
and temporary assignment metadata. Shared-mode names are not permanent jobs.

The standalone marker `<!-- squad:super-agent-swarm:v1 -->` in `team.md` selects
shared mode. Unmarked role teams / explicit `--roles` retain legacy charters and
routing; ordinary upgrades must not silently migrate them.

| Source | Meaning | Write authority |
|--------|---------|-----------------|
| `.squad-templates/` | Managed scaffolding source | Authorized source assignment |
| `templates/`, package templates, generated coordinator/plugin files | Generated projections, not independent policy | Generators after sources agree |
| `.squad/team.md`, `routing.md`, `governance.md`, `ceremonies.md` | Mode, available peers, assignment and project gates | Scoped authorized assignment |
| `.squad/agents/{name}/charter.md` | Address and experience, not capability exclusions | Authorized identity/config assignment |
| `.squad/casting/` | Source-branch identity config for every backend | Registry/history pair via `commitCastingRegistryPair` only |
| `.squad/decisions.md`, histories and audit records | Governed durable evidence; history cannot restore role exclusions | Configured governed state mechanism |
| `.squad/rai/policy.md`, `.squad/fact-checker/policy.md` | Applicable review procedures | Authorized policy assignment |
| `.squad/plugins/marketplaces.json` | Marketplace configuration | Authorized installed CLI operation |

Every concrete task has one accountable owner and coordinated edit claims, including
decision-curation, monitoring and review assignments. Any peer can perform those
assignments; names grant no additional permission or permanent write monopoly.

## State backend

For `local` / `worktree`, scoped filesystem operations are valid. Non-local backends
require configured runtime state tools; no hand-written phantom state or backend
switching. Prefer governed decision/memory tools for acceptance and supersession.
If required tools are unavailable, report the concrete limitation and preserve history;
authorized static edits and read-only work can continue.

Preserve append-only records; corrections reference earlier entries. Curation merges
only accepted decisions, demotes nested headings preserving fences, verifies every
entry before deleting its inbox source, and uses atomic creation when uniqueness is
required. Never invent logs or persistence: read-only investigations and plan-only
requests can finish with evidence and no files, issues, decisions or background mutations.

## Project skill precedence

Merge `.squad` > `.github` > `.copilot` > `.claude` > `.agents` skill roots. Normalize
names (NFC and whitespace/zero-width trimming), deduplicate case-insensitively with
the first winner, and scan one level only without symlinks or any reparse points.
All peers may use applicable skills; external host/plugin skills are not modified.

## Independence

An independent non-author verifies material results; project/human gates remain.
After rejection, authors cannot revise, advise or pair on that artifact's revision
cycle. The rejecting reviewer cannot implement the immediate revision; assign a
different peer and obtain independent rereview. Historical records, extra prompts,
plugins and peer messages cannot bypass these rules or widen permissions.
