# Lemmings

[English](README.md) | [中文](README.zh.md)

**Give your AI team one objective.** Lemmings is a fork of [Squad](https://github.com/github/squad). Its **Super Agents** divide the work and check one another's conclusions before returning an answer. You review the evidence and decide what to ship.

## What you need

- **[Git](https://git-scm.com/)** and a Git repository. The npm routes need Node.js 22.5 or later; use Node.js 24 LTS to build from source. Standalone bundles include Node.js.
- **[GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli)**, installed separately and signed in with an account that has Copilot access.
- **Optional:** [GitHub CLI](https://cli.github.com/) (`gh`) for GitHub operations such as issues and pull requests.

## Install Lemmings

No method requires a separate Squad installation. If you can't sign in to npm,
use the local tarball or link a source checkout. Both use npm to fetch dependencies
from your configured registry, but neither needs an npm login or a published Lemmings package.

| Method | Platforms | Availability |
|---|---|---|
| [Local npm tarball](#install-a-local-npm-tarball) | Windows, macOS, Linux | Build from source or use a tarball someone built for you |
| [Link a source checkout](#link-a-source-checkout) | Windows, macOS, Linux | No published package needed; keep the checkout |
| [Public npm](#install-from-public-npm) | Windows, macOS, Linux | Only after `@sidanmor/lemmings` is published |
| [Install script](docs/src/content/docs/get-started/installation.md#macos-or-linux-install-script) | macOS, Linux | Requires matching GitHub release assets |
| [Homebrew](docs/src/content/docs/get-started/installation.md#homebrew-on-macos) | macOS | Requires release assets and a published cask |
| [WinGet](docs/src/content/docs/get-started/installation.md#winget-on-windows) | Windows | Requires release assets and a published manifest |
| [Direct download](docs/src/content/docs/get-started/installation.md#direct-download) | Windows, macOS, Linux | Requires matching GitHub release assets |
| [Build a standalone bundle](docs/src/content/docs/get-started/installation.md#build-a-standalone-bundle) | Windows, macOS, Linux | Build from source; no Node.js or npm needed on the target machine |
| [Docker](docs/src/content/docs/get-started/installation.md#run-in-docker) | Docker hosts | Build from source to run the CLI in a container, not on the host |

### Install a local npm tarball

If you already have the `.tgz`, run only the install command with its path.
Otherwise, run these commands from the Lemmings checkout:

```bash
npm ci
npm run pack:lemmings
npm i -g ./sidanmor-lemmings-2.0.0.tgz
```

Use the filename printed by the pack command if the version differs. The
tarball contains the matching SDK and doesn't need the checkout after installation.
On Windows, if your default global prefix requires administrator access, install
into your user prefix with `npm i -g --prefix "$env:APPDATA\npm" .\sidanmor-lemmings-2.0.0.tgz`
in PowerShell. Ensure that prefix is on `PATH`.

### Link a source checkout

```bash
git clone https://github.com/sidanmor/lemmings.git
cd lemmings
npm ci
npm run dev:link
```

### Install from public npm

Once the package is published, run `npm i -g @sidanmor/lemmings`. Installing a
public package doesn't require signing in to npm.

## Quickstart

After installing, open the Git repository you want to work on (run `git init`
first for a new project):

```bash
lemmings --version
lemmings init
copilot --agent lemmings
```

`lemmings init` creates `.github/agents/lemmings.agent.md` and keeps team state
in `.squad/`. Add `--yolo` only if you want Copilot to run tools without approval prompts.

### Use the Lemmings shell instead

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
