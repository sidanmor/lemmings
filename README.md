# Lemmings

[English](README.md) | [中文](README.zh.md)

**Give your AI team one objective.** Lemmings is a fork of [Squad](https://github.com/github/squad). Its **Super Agents** divide the work and check one another's conclusions before returning an answer. You review the evidence and decide what to ship.

## What you need

- **[Git](https://git-scm.com/), Node.js, and npm** to build and link the CLI on Windows, macOS, or Linux. Node.js 24 LTS with its bundled npm is recommended. The CLI declares a minimum of Node.js 22.5, but the checkout's locked development tools require a newer version.
- **[GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli)** for the interactive `lemmings` shell. Install it separately, start `copilot`, and sign in with an account that has Copilot access.
- **Optional:** [GitHub CLI](https://cli.github.com/) (`gh`) for GitHub operations such as issues and pull requests. Use `gh auth login` for those operations; it is not required to link Lemmings.

## 1. Install from the Lemmings checkout

In your first terminal, open the root of the [Lemmings fork](https://github.com/sidanmor/lemmings) checkout. The repository name alone doesn't tell you which CLI a revision builds. **Check the workspace before linking:**

```bash
npm pkg get name --workspace packages/squad-cli
```

The output must include `@sidanmor/lemmings-cli`. If it shows `@bradygaster/squad-cli`, stop and switch to the checkout containing Lemmings. From the correct checkout, run:

```bash
npm ci
npm run dev:link
lemmings --version
```

`dev:link` builds the CLI with its matching SDK and links the **`lemmings`** command to this checkout. Keep the checkout in place. No published Lemmings package is required, and you can keep upstream `squad` installed.

## 2. Run your first objective in your project

Open a **second terminal in the Git repository you want the agents to work on**, not in the Lemmings checkout. For a new project, create its directory and run `git init` there first. Then run:

```bash
lemmings init "Identify how this project is tested. Verify one test command and report the result."
lemmings
```

`init` creates `.squad/team.md` in your project. The interactive shell picks up the saved objective once; you don't need to repeat it or approve a cast. Two peers start the work, and a different peer checks the proposed answer. To check the project setup afterward, run `lemmings doctor` from the same directory.

## Other ways to work with your team

- **Native Copilot:** Both the fork's CLI and its public Copilot agent are `lemmings`. In the initialized project, run `copilot --agent lemmings`, use `/agent lemmings` in Copilot CLI, or select **Lemmings** in VS Code's Copilot Chat. The generated entry is `.github/agents/lemmings.agent.md`; shared state stays in `.squad/`.
- **Other clients:** Copilot is the default. Choose a client with `lemmings init --client <name>`: `copilot`, `claude` (Claude Code), `kiro`, `opencode`, `cursor`, `codex` (OpenAI Codex), or `antigravity` (Google Antigravity). Use a comma-separated list such as `copilot,cursor,codex`, or `all`. See the [per-client launch and MCP setup guide](docs/src/content/docs/scenarios/using-squad-across-clients.md) for sign-in and model access.
- **Role-based teams:** Existing specialist teams keep their roster. Use `lemmings init --roles` only if you want to create a new team with fixed roles rather than the default swarm.

### Shared-peer safety

In shared mode, names and experience do not limit capability. Coordination, decision
curation, monitoring and review are temporary assignments; permissions and human
approval gates still apply. The SDK swarm runner forwards the caller's permission
handler, fails the objective on denial, and uses fresh peers for revisions after
rejection so authors and the rejecting reviewer cannot revise the artifact.

Swarm shell permissions use the same turn-scoped, hash-bound approval queue as
the backend harnesses. Reply with the displayed `approve <id>` or `deny <id>`;
denial fails the objective, and cancellation closes pending approvals.
SDK lifecycle spawns accept assignment-scoped `sessionConstraints` with
`availableTools`, `excludedTools`, `onPermissionRequest` and `onUserInputRequest`.
Pass a read-only tool allowlist for investigations; shared instructions never
widen these constraints or replace the caller's approval handler.

Opt an existing **local** team into shared instructions explicitly:

```bash
lemmings upgrade --shared-agents --dry-run
lemmings upgrade --shared-agents
```

The migration preserves stable IDs, casting, histories, custom charters and
skills, and materializes the canonical `.squad/shared-instructions.md`.
Repeating it is idempotent; ordinary upgrades do not opt legacy teams in.
Linked/external teams and non-local state backends must be resolved at their
authoritative root first. SDK callers can use `migrateTeamToShared(root, { dryRun })`.

Project skills merge one level from `.squad`, `.github`, `.copilot`, `.claude`,
then `.agents` (each under `skills/`): first normalized case-insensitive name wins.
Reparse/symbolic-link paths are skipped. Custom skills survive migration and
Claude projection; role affinity is advisory, never a capability restriction.

### SDK reliability controls

History updates through agent handles are serialized across callers; filesystem
providers also coordinate across processes. Filesystem writes replace files
atomically rather than truncating the previous version.

SDK callers can bound an entire swarm objective without changing its per-turn timeout:

```typescript
import { runSuperAgentSwarm } from '@bradygaster/squad-sdk';

await runSuperAgentSwarm('Investigate the failing build', {
  client,
  sessionConfig: { workingDirectory: projectRoot, onPermissionRequest },
  maxDurationMs: 300_000,
  maxTokens: 100_000,
  maxEstimatedCost: 2,
  onUsage: usage => console.log(usage.totalTokens, usage.estimatedCost),
});
```

Limits are optional and include every peer, synthesis and verification. Usage
ceilings stop work when reported consumption reaches the limit; in-flight work
can overshoot. Cost is estimated USD, not a billing guarantee. The usage callback
reports `unpricedUsageEvents` when pricing is unavailable. Token/cost budgets
fail explicitly on missing usage; cost budgets also fail on unknown pricing.
All pending work is cancelled when a budget is exhausted.

### Recorded objectives

Opt into a flight recorder, acceptance contracts, crash recovery and relevant
evidence-backed memory from a local shared team:

```shell
lemmings objective run "Investigate the failing parser test" --id parser --mode quick
lemmings objective report parser
lemmings objective resume parser
```

Use `--contract <json>` for artifact, command and human completion gates, and
`--memory <json>` for provenance-bearing references. Resume uses fresh peers and
approvals, revalidates workspace content, and retains cumulative budget ceilings.
See [Recorded objectives](docs/src/content/docs/features/objective-runs.md) for
execution modes, report export, memory invalidation and recovery limits.

Recorded objectives also support an interactive HTML debugger, read-only
spec-to-contract proposals with human approval, conservative change-aware
recovery, isolated competing-solution arenas, explicitly budgeted regression
suites and preview-before-export redacted evidence bundles. These paths are
opt-in; worktrees are not a sandbox and redaction is best-effort.

## Next steps

- [First session guide](docs/src/content/docs/get-started/first-session.md) — working with your team.
- [GitHub Agentic Workflows](docs/src/content/docs/guide/gh-aw.md) — setup and usage.
- [Lemmings documentation](docs/src/content/docs) — upgrades, features, and reference guides. To browse the site locally, see the [docs preview instructions](docs/README.md).
- [Contributing](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)
