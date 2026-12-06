---
name: "squad-help"
description: "Distinguish the Squad coordinator, command-catalog skill, installed CLI and GitHub workflow slash commands."
allowedTools: []
confidence: high
domain: squad-onboarding
---

# Using Squad

Squad is a coordinator agent; `squad` and `squad-commands` are command-catalog skills.
They are distinct surfaces, not mutually exclusive definitions.

| Surface | Invocation |
|---------|------------|
| Coordinator agent | Available host agent selector or `task(agent_type="Squad", prompt=...)` |
| Command catalog | `skill("squad")`, `skill("squad-commands")`, or "squad commands" |
| Installed fork CLI | `lemmings init`, `lemmings upgrade`, `lemmings --help` |
| GitHub Agentic Workflow | `/squad ...` in an issue after authorized installation |
| Host skill slash menu | `/squad` only if that host exposes user-invocable skills; verify support |

Do not claim that slash menus universally exist or universally cannot exist.
Do not confuse the catalog with starting a coordinator or an external workflow.
For trivial questions, answer directly rather than spawning another coordinator.

## Initialization and existing teams

Resolve the team root. A failed or denied read is not absence. Fresh local
`lemmings init` defaults to shared peers. An existing roster is preserved on
ordinary upgrade or re-init; migration is explicit. Legacy role setup is `--roles`.
Never replace a linked team with a local scaffold or fetch an unapproved launcher.

Marked shared mode (`<!-- squad:super-agent-swarm:v1 -->`) uses the full identical
`.squad/shared-instructions.md` baseline materialized from `SUPER_AGENT_CHARTER`
for all working/support peers, including lightweight prompts. Names are addresses,
not jobs; coordination, Scribe, Ralph, RAI review and verification are temporary.
Each task has one accountable owner, scoped edit claims and independent non-author
review. Rejected artifact authors cannot revise, advise or pair; the rejecting
reviewer cannot implement the immediate revision. Obtain independent rereview.

`@copilot` remains external asynchronous GitHub execution, not a local synchronous peer.
Equal capabilities never widen permissions. Read-only investigations and plan-only
requests can finish with evidence and no files, issues, decisions, logs or background mutations.

## Skill discovery

Merge `.squad` > `.github` > `.copilot` > `.claude` > `.agents` project skill roots,
normalized case-insensitive name deduplication, one-level traversal without symlinks
or reparse points. Installed bundled skills normally live in `.github/skills`;
`.squad-templates/skills` is this repository's managed source, not a runtime search root.
