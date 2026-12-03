# Lemmings CLI

`@sidanmor/lemmings-cli` is the private CLI workspace for [Lemmings](https://github.com/sidanmor/lemmings), a fork of Squad. Give the swarm one objective: peers divide the work and verify the result. Existing role-based teams are supported too.

See the [changelog](../../CHANGELOG.md) for project history.

## Installation

### Prerequisites

- **Git** — Squad stores team state in a repository
- **GitHub Copilot CLI** — provides the AI backend and is installed separately
- **GitHub CLI** (`gh`) — required only for GitHub issue, pull request, and work-loop operations

Node.js 22.5 or later is required for npm installs. The standalone
methods below vendor Node.js and do not require npm or access to the npm
registry.

### Link from the fork checkout

```bash
git clone https://github.com/sidanmor/lemmings.git
cd lemmings
npm ci
npm run dev:link
```

The fork installs only `lemmings`. The upstream `squad` executable is neither installed nor replaced. Keep the checkout in place; the fork uses its matching workspace SDK.

### Install without npm (requires published fork artifacts)

**macOS with Homebrew:**

```bash
brew tap sidanmor/lemmings
brew install --cask lemmings

# Early-release channels
brew install --cask lemmings-preview
brew install --cask lemmings-insider
```

**Windows with WinGet:**

```powershell
winget install --id sidanmor.Lemmings --exact

# Early-release channels
winget install --id sidanmor.Lemmings.Preview --exact
winget install --id sidanmor.Lemmings.Insider --exact
```

Only one fork channel can own the `lemmings` command at a time. Uninstall the current
cask or package before switching channels.

**macOS or Linux with the verified install script:**

```bash
curl -fsSL https://raw.githubusercontent.com/sidanmor/lemmings/dev/scripts/install.sh | sh
```

You can also download the archive for your platform directly from
[fork releases](https://github.com/sidanmor/lemmings/releases).
See [Standalone Install](../../docs/src/content/docs/features/standalone-install.md)
for checksums, custom install locations, and CI usage.

### Verify Installation

```bash
lemmings --version
```

## Quick Start

In the Git repository where you want the team to work (not the CLI checkout):

```bash
# 1. Initialize Lemmings in your repo
lemmings init
lemmings doctor    # Validate this project's setup

# 2. Launch the interactive shell and talk to your team
lemmings
```

The `init` command creates a `.squad/` directory with default agents and configuration. Then `lemmings` opens the interactive shell. The agent name in `copilot --agent squad` stays unchanged.

**Example:**

```
◆ lemmings> Add a login page and verify that an invalid password shows an error.
◆ lemmings> /status
```

## Commands Reference

For detailed documentation on each command, see the [CLI reference](../../docs/src/content/docs/reference/cli.md).

### Core Commands

| Command | Purpose |
|---------|---------|
| `lemmings` | Enter interactive shell (no arguments) |
| `lemmings init` | Initialize Squad in current repo (idempotent) |
| `lemmings status` | Show which squad is active and why |
| `lemmings doctor` | Validate setup integrity and diagnose issues |
| `lemmings upgrade` | Update Squad-owned files to latest version |

### Team Management

| Command | Purpose |
|---------|---------|
| `lemmings cast --name <name> --role <role>` | Add a new agent to your team (alias: `hire`) |
| `lemmings copilot` | Add the @copilot coding agent |
| `lemmings copilot --off` | Remove @copilot from the team |
| `lemmings copilot --auto-assign` | Enable auto-assignment for @copilot |

### Work & Automation

| Command | Purpose |
|---------|---------|
| `lemmings triage` | Auto-triage issues and assign to agents |
| `lemmings triage --interval <min>` | Run triage continuously (default: 10 min) |
| `lemmings plugin` | Manage plugin marketplaces (add/remove/list/browse) |

### Export & Import

| Command | Purpose |
|---------|---------|
| `lemmings export` | Export team to a portable JSON snapshot |
| `lemmings export --out <path>` | Export to custom path |
| `lemmings import <file>` | Import team from snapshot (or existing squad) |
| `lemmings import <file> --force` | Replace existing team (archives old one) |

### Utilities

| Command | Purpose |
|---------|---------|
| `lemmings scrub-emails [directory]` | Remove email addresses from `.squad/` state files |
| `lemmings --version` | Print installed version |
| `lemmings help` | Show command help |

## Interactive Shell

Run `lemmings` with no arguments to enter the REPL. You'll see:

```
◆ lemmings>
```

### Shell Commands

All shell commands start with `/`.

| Command | Purpose |
|---------|---------|
| `/status` | Show active agents, sessions, recent decisions |
| `/history` | View session log — tasks, decisions, agent work |
| `/agents` | List team members with roles and expertise |
| `/sessions` | List saved sessions |
| `/resume <id>` | Restore a past session |
| `/clear` | Clear terminal output |
| `/help` | Show all commands |
| `/quit` | Exit the shell (also: `Ctrl+C`) |

### Addressing Agents

In an existing role-based team, use agent names to route messages. Name matching is **case-insensitive**:

```
◆ lemmings> @Neo, review the architecture
◆ lemmings> @trinity fix the login bug
◆ lemmings> Summarize the latest decisions
```

Omit the agent name and the coordinator routes to the best fit.

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `↑` / `↓` | Scroll command history |
| `Ctrl+A` | Jump to start of line |
| `Ctrl+E` | Jump to end of line |
| `Ctrl+U` | Clear to start of line |
| `Ctrl+K` | Clear to end of line |
| `Ctrl+W` | Delete previous word |
| `Ctrl+C` | Exit shell |

## .squad/ Directory Structure

When you run `lemmings init`, Squad creates a `.squad/` directory with this structure:

```
.squad/
├── team.md                # Roster — agent names, roles, human members
├── routing.md             # Work routing rules (which agent handles what)
├── decisions.md           # Architectural decisions log (append-only)
├── directives.md          # Permanent team rules and conventions
├── ceremonies.md          # Team ceremonies and rituals
├── casting-state.json     # Agent names, universe theme
├── model-config.json      # Per-agent model overrides
├── manifest.json          # Squad metadata and version
├── config.json            # Local config (teamRoot, etc.)
├── agents/                # Agent knowledge files
│   ├── neo/
│   │   ├── charter.md     # Role definition, expertise
│   │   └── history.md     # Accumulated knowledge
│   └── ...
├── skills/                # Reusable knowledge (markdown files)
│   ├── auth-rate-limiting.md
│   └── ...
└── sessions/              # Saved REPL sessions
```

### Key Files

**`team.md`** — Defines your roster:

```markdown
## Team

🏗️  Neo       — Lead        Scope, decisions, code review
⚛️  Trinity   — Frontend    React, TypeScript, UI
🔧  Morpheus — Backend     Node.js, Express, databases
🧪  Tank     — Tester      Jest, integration tests
```

**`routing.md`** — Controls work assignment:

```markdown
# Routing Rules

**Frontend changes** → Trinity
**Backend API work** → Morpheus
**Database migrations** → Morpheus
**Test writing** → Tank
**Architecture** → Neo
```

**`decisions.md`** — Append-only architectural log (agents read this before every task):

```markdown
### 2025-03-20: Use Zod for API validation
**By:** Morpheus
**What:** All API input validation uses Zod schemas
**Why:** Type-safe, composable, generates TypeScript types
```

**`directives.md`** — Permanent rules agents always follow:

```markdown
- Always use TypeScript strict mode
- No any/unknown casts
- All database queries through Prisma, no raw SQL
```

## Built-in Skills

When you run `lemmings init`, Squad installs curated skills into `.github/skills/`. These skills teach your agents best practices and conventions:

| Skill | Purpose |
|-------|---------|
| `squad-conventions` | Squad behavioral conventions |
| `error-recovery` | Graceful error recovery patterns |
| `secret-handling` | Secrets management and credential safety |
| `git-workflow` | Git workflow conventions and branch management |
| `session-recovery` | Session checkpoint and recovery patterns |
| `reviewer-protocol` | Code review protocol and reviewer gate patterns |
| `test-discipline` | Test-first discipline and coverage expectations |
| `agent-collaboration` | Multi-agent collaboration and handoff patterns |

Each skill is a `SKILL.md` file inside `.github/skills/<skill-name>/`.

### Skill lifecycle

- **`lemmings init`** — Installs the manifest skills on first run. If `.github/skills/` already has content, init skips skill installation (idempotent).
- **`lemmings upgrade`** — Refreshes manifest skills to their latest versions. Skills marked `overwriteOnUpgrade: true` (all built-in skills) are always updated to pick up fixes and improvements.

### Adding custom skills

You can add your own skills by creating a new directory under `.github/skills/`:

```
.github/skills/my-custom-skill/
└── SKILL.md
```

Custom skills are not overwritten during upgrade because they are not part of the built-in manifest.

## Configuration

### .squadrc / config.json

Squad looks for `.squad/config.json` to customize behavior:

```json
{
  "teamRoot": "./team-config",
  "maxAgents": 10,
  "modelDefaults": {
    "temperature": 0.7
  }
}
```

### Environment Variables

| Variable | Purpose | Example |
|----------|---------|---------|
| `SQUAD_CLIENT` | Detected platform | `cli`, `vscode` |
| `COPILOT_TOKEN` | Copilot auth token (SDK usage) | `gho_...` |

### Squad Resolution Order

When Squad starts, it looks for `.squad/` in this order:

1. Current directory (`./.squad/`)
2. Parent directories (walk up to project root)

First match wins. Squad never resolves a squad from your user profile: outside a
project (no `.squad/` in the directory tree) state commands such as `lemmings status`,
`lemmings doctor` and `lemmings cast` fail with `No squad in this directory` — run
`lemmings init` in the project first.

## Troubleshooting

### Run `lemmings doctor`

When something isn't working, run:

```bash
lemmings doctor
```

This performs a comprehensive diagnostic check:

- `.squad/` directory structure
- Required files: `team.md`, `routing.md`, `decisions.md`
- Agent directory and count
- Configuration validity
- Team root resolution (remote mode)

**Example output:**

```
🩺 Squad Doctor
═══════════════

Mode: local

✅  .squad/ directory exists — directory present
✅  team.md found — file present
✅  routing.md found — file present
✅  agents/ directory exists (4 agents)
✅  decisions.md exists — file present

Summary: 5 passed, 0 failed
```

### Common Issues

**Missing `.squad/` directory**

Run `lemmings init` to create it.

**Authentication errors**

Ensure GitHub Copilot is installed and you're authenticated. Check your token:

```bash
gh auth status
```

**Node.js version mismatch**

The npm package requires Node.js 22.5 or later. Check your version:

```bash
node --version
```

Standalone installations vendor a compatible runtime and do not use the system
Node.js installation.

**ESM import errors**

Squad is an ESM-only module. If you see import errors from an npm installation,
ensure your Node.js version is 22.5 or later.

## Links

- **Documentation:** [Lemmings guides](../../docs/src/content/docs) · [Local docs preview](../../docs/README.md)
- **CLI Reference:** [Commands and configuration](../../docs/src/content/docs/reference/cli.md)
- **SDK:** [Matching workspace SDK](../squad-sdk)
- **GitHub:** [sidanmor/lemmings](https://github.com/sidanmor/lemmings)
- **Issues:** [Lemmings issues](https://github.com/sidanmor/lemmings/issues)

## License

MIT. See [LICENSE](../../LICENSE) in the repository root.
