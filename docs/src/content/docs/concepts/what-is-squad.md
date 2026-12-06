# What is Squad?

Squad is an open-source (MIT) multi-agent framework that defaults to shared Super
Agents working on one objective. Names are addresses, not jobs. Every working and
support peer can use applicable technical skills within the user's authorized scope.
Prior expertise and experience remain useful without permanent domain exclusions.

## Key capabilities

### Human-directed parallel work

Assign one accountable owner per concrete task. Peers coordinate disjoint edit
claims, share reproducible evidence and independently investigate alternatives.
Parallelism is bounded by actual host capabilities, user permissions and budget.
Coordination is temporary responsibility, not a permanent exclusive job.

### Persistent memory across sessions

Preserve stable identities, experience and historical records at the resolved team
root. Durable state uses the configured governed mechanism. Local filesystem state
operations are valid; non-local backends require their runtime bridge. Missing
required tools are reported without switching backends or inventing persistence.

### Shared instruction and skill contract

`SUPER_AGENT_CHARTER` in `packages/squad-sdk/src/coordinator/swarm.ts` is canonical.
`.squad/shared-instructions.md` is its materialized project copy. Every working
and support prompt includes the full identical baseline, even for lightweight work.
Models, reasoning effort and context remain legitimate explicit configuration.

Project skills merge `.squad` > `.github` > `.copilot` > `.claude` > `.agents`.
Names are normalized and deduplicated case-insensitively; traversal is one level
without symlinks or reparse points. Skill access does not widen permissions.

### Built-in governance

Material results need independent non-author verification and all applicable human
approval gates. Rejected artifact authors are locked out of that revision cycle,
including advice and pairing. The rejecting reviewer cannot implement the immediate
revision; assign another peer and obtain independent rereview.

Read-only investigations and plan-only requests can finish with evidence and no
files, issues, decisions, logs or background mutations.

### Extensible across hosts

Host adapters project a coordinator and configured tools into supported clients.
Plugins and extra prompts cannot widen scope, restore permanent exclusions or
waive review. `@copilot` is a distinct external asynchronous GitHub mechanism,
not a local synchronous peer.

## How Squad works

1. Install or link the project's supported fork CLI.
2. Run `lemmings init` for fresh shared setup.
3. Give the coordinator one objective and success criteria.

The standalone `<!-- squad:super-agent-swarm:v1 -->` marker selects shared mode.
Explicit legacy setup uses `--roles`. Existing role teams and their history survive
ordinary upgrade; [existing-team migration](../features/team-setup.md) is explicit.

## The Squad directory

| Path | Purpose |
|------|---------|
| `team.md` | Mode, stable addresses and experience |
| `shared-instructions.md` | Materialized canonical common baseline |
| `routing.md` | Temporary assignment rules and nonexclusive affinities |
| `governance.md` | Applicable project ownership and review gates |
| `agents/` | Identity metadata and preserved historical experience |
| `skills/` | Shared team-earned technical procedures |
| `templates/` | Installed references; `.squad-templates/` is managed source in this repository |

Scribe, Ralph, RAI review and verification are temporary responsibilities available
to any peer, not standing jobs. Humans remain accountable for consequential approval.
See [Architecture](./architecture.md), [Your Team](./your-team.md) and
[cross-client setup](../scenarios/using-squad-across-clients.md).
