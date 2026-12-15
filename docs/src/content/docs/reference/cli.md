# CLI Reference

Commands, shell interactions, configuration files, and environment variables for the Lemmings CLI.

---

## Installation

```bash
# With Git and Node.js 22.5+
git clone https://github.com/sidanmor/lemmings.git
cd lemmings
npm ci
npm run dev:link
```

Keep the checkout in place, then switch to your own project directory. See
[Installation](../get-started/installation.md) for prerequisites, updates, and
standalone options that require published fork artifacts.

---

## CLI Commands (17 commands)

| Command | Description | Requires `.squad/` |
|---------|-------------|:------------------:|
| `lemmings` | Enter the fork's interactive shell (no arguments). For native Copilot, use `copilot --agent lemmings`. | No |
| `lemmings init` | Initialize Squad in the current repo (idempotent — safe to run multiple times) | No |
| `lemmings init --state-backend <type>` | Initialize with a specific state backend (`local`, `orphan`, `two-layer`) | No |
| `lemmings init --client <list>` | Also project Squad into other AI hosts: comma-separated `copilot`, `claude`, `kiro`, `opencode`, `cursor`, `codex`, `antigravity`, or `all`; persisted in `.squad/config.json` `clients[]` | No |
| `lemmings init --no-vscode-default` | Skip writing `chat.newSession.defaultMode` to `.vscode/settings.json` | No |
| `lemmings init --mode remote <path>` | Initialize linked to a remote team root (dual-root mode) | No |
| `lemmings link <team-repo-path>` | Link project to a remote team root | Yes |
| `lemmings loop` | Run a prompt-driven work loop from `loop.md` | Yes |
| `lemmings loop --init` | Create a starter `loop.md` file | Yes |
| `lemmings loop --file <path>` | Run a loop from a custom file path | Yes |
| `lemmings start [--tunnel] [--port N] [--command cmd]` | Start Copilot with remote phone access via PTY and WebSocket | No |
| `lemmings status` | Show which squad is active and why | Yes |
| `lemmings doctor` | Validate squad setup integrity and diagnose issues (alias: `heartbeat`) | Yes |
| `lemmings health [--json]` | Check team readiness; JSON includes the versioned runtime, state backend, and resolved team metadata | Yes |
| `lemmings upgrade` | Upgrade Squad-owned files to latest version; locally customized files are saved as `<file>.local-backup` | Yes |
| `lemmings upgrade --client <list>` | Add hosts to the configured set and refresh every configured host projection; user settings in `.mcp.json`, `.kiro/settings/mcp.json`, `opencode.json`, `.cursor/mcp.json` and `.codex/config.toml` are preserved | Yes |
| `lemmings upgrade --state-backend <type>` | Migrate state backend (`orphan`, `two-layer`); installs git hooks automatically | Yes |
| `lemmings upgrade --migrate-directory` | Rename legacy `.ai-team/` directory to `.squad/` | Yes |
| `lemmings roster add <rai\|fact-checker\|all> [--dry-run]` | Explicitly add optional built-ins to `team.md`; previews the exact diff, verifies a byte-exact backup, and records provenance | Yes |
| `lemmings roster remove <rai\|fact-checker\|all> [--dry-run]` | Remove only provenance-owned rows and restore prior bytes when otherwise unchanged (`disable` and `uninstall` are aliases) | Yes |
| `lemmings triage` | Auto-triage issues and assign to team (primary name; `watch` is an alias) | Yes |
| `lemmings triage --interval <min>` | Continuous triage (default: every 10 min) | Yes |
| `lemmings watch --execute` | Enable work execution (spawn Copilot to work on issues) | Yes |
| `lemmings watch --monitor-teams` | Scan Teams for actionable messages each round | Yes |
| `lemmings watch --monitor-email` | Scan email for alerts and action items each round | Yes |
| `lemmings watch --board` | Enable project board lifecycle management | Yes |
| `lemmings watch --two-pass` | Use two-pass scanning (lightweight → hydrate) | Yes |
| `lemmings watch --wave-dispatch` | Parallel sub-task execution within issues | Yes |
| `lemmings watch --retro` | Enforce retrospective checks | Yes |
| `lemmings watch --decision-hygiene` | Auto-merge decision inbox | Yes |
| `lemmings watch --max-concurrent N` | Max parallel issues per round (default: 1) | Yes |
| `lemmings watch --timeout N` | Per-issue timeout in minutes (default: 30) | Yes |
| `lemmings watch --max-rounds N` | Stop after N completed rounds | Yes |
| `lemmings watch --max-duration D` | Stop after a duration such as `8h` (ms, s, m, h, d) | Yes |
| `lemmings watch --claims <none\|git-ref>` | Claim issues before dispatch so several watchers never pick the same one (default: `none`; config: `watch.claims`) | Yes |
| `lemmings watch --copilot-flags "..."` | Extra flags for Copilot CLI | Yes |
| `lemmings shell` | **Deprecated** — Launch interactive shell explicitly. Use `copilot --agent lemmings` instead. | No |
| `lemmings copilot` | Add the @copilot coding agent to the team | Yes |
| `lemmings copilot --off` | Remove @copilot from the team | Yes |
| `lemmings copilot --auto-assign` | Enable auto-assignment for @copilot | Yes |
| `lemmings plugin marketplace add\|remove\|list\|browse` | Manage plugin marketplaces | Yes |
| `lemmings export` | Export squad to a portable JSON snapshot | Yes |
| `lemmings export --out <path>` | Export to a custom path | Yes |
| `lemmings import <file>` | Import a squad from an export file | No |
| `lemmings import <file> --force` | Replace existing squad (archives the old one) | No |
| `lemmings aspire` | Launch Aspire dashboard for observability | No |
| `lemmings aspire --docker` | Force Docker mode for Aspire | No |
| `lemmings dashboard` | Live local page of the team's Claude Code sessions on 127.0.0.1 (`stop`, `status`, `--detach`, `--open`, `--session <id>`, `--stream <file>`); see [Claude Code plugin](../features/claude-code-plugin.md#team-dashboard) | No |
| `lemmings objective run "<goal>" [--id <id>]` | Opt into a recorded local swarm objective; `--mode quick\|thorough`, explicit budget overrides, `--contract <json>` and `--memory <json>` | Yes |
| `lemmings objective resume <id> [--restart-changed]` | Resume with fresh peers/approvals and cumulative ceilings; changed content requires explicit restart | Yes |
| `lemmings objective report <id> [--format markdown\|json]` | Export a local objective's timeline, acceptance evidence, usage and result without running agents; see [Recorded objectives](../features/objective-runs.md) | Yes |
| `lemmings upstream add\|remove\|list\|sync` | Manage upstream Squad sources | Yes |
| `copilot --agent lemmings` | Launch the native Copilot coordinator in an initialized project (or use `/agent lemmings` in Copilot CLI) | Yes |
| `lemmings nap` | Context hygiene (compress, prune, archive .squad/ state) | Yes |
| `lemmings nap --deep` | Same as `lemmings nap`, but keeps only the last 3 `##` history sections (default 5) | Yes |
| `lemmings nap --dry-run` | Preview cleanup actions without changes | Yes |
| `lemmings scrub-emails [directory]` | Remove email addresses from Squad state files (default: `.squad/`) | No |
| `lemmings state-mcp [--experimental-backend]` | Run the `squad_state` stdio MCP server; pass `--experimental-backend` (or `SQUAD_EXPERIMENTAL_BACKEND=1`) to also expose the 11 experimental `squad_backend_*` conversation tools (transcript/event-log only until a harness is registered) | Yes |
| `lemmings --version` | Print installed version | No |

`lemmings health --json` preserves the `squad-health/v1` schema and includes `metadata` fields for `cliVersion`, `sdkVersion`, `stateBackend`, `resolvedTeamRoot` (the directory that contains `.squad`), `resolvedSquadDir` (the squad directory itself), `bridgeVersion`, and `launchMode`. `resolvedTeamDir` is kept for existing consumers and holds the same value as `resolvedTeamRoot`; despite its name, it is not the squad directory. Human-readable output is unchanged.

The `squad_state_health` MCP tool includes the same fields in a JSON `Health metadata` line while retaining its existing state and storage lines.

### Remote Init Mode

Use `--mode remote` to link your project to a shared team root:

```bash
lemmings init --mode remote ../team-repo
```

In dual-root mode, project-specific state lives in your local `.squad/` while team identity (casting, charters, shared decisions) lives in the remote location. This is useful for monorepos or organizations with a shared team definition.

---

### lemmings start

Start Copilot with optional remote access via phone. Spawns Copilot in a PTY and mirrors to your phone via WebSocket + devtunnel.

**Flags:**

- `--tunnel` — Create a devtunnel for remote access (shows QR code for phone scanning). Requires `devtunnel` CLI installed and authenticated (`devtunnel user login`).
- `--port <N>` — Specific WebSocket port (default: random). Example: `--port 3456`
- `--command <cmd>` — Run a custom command instead of copilot. Example: `--command powershell`
- All copilot flags pass through. Example: `lemmings start --tunnel --yolo` or `lemmings start --tunnel --model gpt-5.6-luna`

**Examples:**

```bash
# Basic local PTY (no phone access)
lemmings start

# With phone access + devtunnel
lemmings start --tunnel
# Output: QR Code, URL, Session ID

# Custom port, local only
lemmings start --port 3456

# Custom command with tunnel
lemmings start --tunnel --command powershell

# Copilot flags pass through
lemmings start --tunnel --yolo
lemmings start --tunnel --model gpt-5.6-luna --no-config
```

For details on architecture, security, mobile keyboard, and troubleshooting, see [Remote Control Guide](../features/squad-rc.md).

---

### lemmings loop

Run a prompt-driven work loop from a `loop.md` file. Each cycle, Loop sends your prompt to Copilot and loops again at your chosen interval.

**Basic usage:**

```bash
lemmings loop                               # Run the loop from loop.md
lemmings loop --init                        # Create a starter loop.md
lemmings loop --file scripts/monitor.md     # Run a custom loop file
```

**Flags:**

- `--init` — Create a starter `loop.md` file in your project
- `--file <path>` — Path to loop file (default: `loop.md` in project root)
- `--interval <N>` — Override loop interval in minutes (default: from frontmatter)
- `--timeout <N>` — Override cycle timeout in minutes (default: from frontmatter)
- `--copilot-flags "..."` — Pass extra flags to Copilot CLI
- `--agent-cmd <cmd>` — Custom agent command; use one standalone `{prompt}` token to place the prompt (advanced)
- `--monitor-email` — Scan email for alerts each cycle (requires WorkIQ MCP)
- `--monitor-teams` — Scan Teams for action items each cycle (requires WorkIQ MCP)
- `--self-pull` — Run `git fetch && git pull` before each cycle

**Frontmatter reference:**

Loop.md requires YAML frontmatter with:

| Field | Type | Description |
|-------|------|-------------|
| `configured` | boolean | Safety check — must be `true` to run (prevents accidental execution) |
| `interval` | number | Minutes between cycles (default: 10) |
| `timeout` | number | Max runtime in minutes per cycle (default: 30) |
| `description` | string | Human-readable description of the loop |

**Examples:**

```bash
# Create a starter loop
lemmings loop --init

# Edit loop.md, then run it
lemmings loop

# Run with faster interval (overrides frontmatter)
lemmings loop --interval 3

# Run with monitoring
lemmings loop --monitor-email --monitor-teams

# Run a named loop file
lemmings loop --file scripts/ci-monitor.md

# Run with custom Copilot model
lemmings loop --copilot-flags "--model gpt-5.6-luna"
```

**Example loop.md:**

```markdown
---
configured: true
interval: 10
timeout: 20
description: "Monitor failing CI and fix issues"
---

# CI Monitor Loop

Each cycle, you will:

1. Check GitHub Actions for failures in main branch
2. If failures exist, investigate the top 1-2
3. If fixable, create a PR with the fix
4. Report findings (failures found, fixes created)

Keep cycles to 20 minutes max.
```

**MCP auto-injection:** When using the default Copilot agent, `lemmings loop` automatically injects `--yolo --additional-mcp-config @.mcp.json` into every Copilot invocation. See [Copilot CLI MCP Trust Gate](../features/copilot-mcp-trust.md).

For complete documentation and examples, see [Loop — Prompt-driven work loop](../features/loop.md).

---

Enter the shell with `lemmings` (no arguments). You'll see:

```
◆ lemmings>
```

### Shell Commands

All shell commands start with `/`.

| Command | What it does |
|---------|-------------|
| `/status` | Show active agents, sessions, recent decisions |
| `/history` | View session log — tasks, decisions, agent work |
| `/agents` | List team members with roles and expertise |
| `/sessions` | List saved sessions |
| `/resume <id>` | Restore a past session |
| `/version` | Show version |
| `/clear` | Clear terminal output |
| `/help` | Show all commands |
| `/quit` | Exit the shell (also: `Ctrl+C`) |

### Addressing Agents

```
◆ lemmings> @Keaton, analyze the architecture
◆ lemmings> Keaton, set up the database schema
◆ lemmings> Build a blog post about our casting system
```

Agent name matching is **case-insensitive** — `@keaton`, `@Keaton`, and `@KEATON` all route to the same agent. Name an agent to route directly. Omit the name and the coordinator routes to the best fit.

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

---

## Configuration Files

### `.squad/` Directory Structure

```
.squad/
├── team.md              # Roster — agent names, roles, human members
├── routing.md           # Work routing rules
├── decisions.md         # Architectural decisions log
├── directives.md        # Permanent team rules and conventions
├── casting-state.json   # Agent names, universe theme
├── model-config.json    # Per-agent model overrides
├── ceremonies.md        # Team ceremonies and rituals
├── skills/              # Reusable knowledge (markdown files)
│   ├── auth-rate-limiting.md
│   └── ...
└── agents/
    ├── neo/
    │   ├── charter.md          # Role definition, expertise, tools
    │   ├── history.md          # Accumulated knowledge
    │   └── history-archive.md  # Old history sections moved out by squad nap
    └── ...
```

### `team.md`

Defines the roster. Squad generates this during init, but you can edit it:

```markdown
## Team

🏗️  Neo      — Lead          Scope, decisions, code review
⚛️  Trinity  — Frontend Dev  React, TypeScript, UI
🔧  Morpheus — Backend Dev   Node.js, Express, Prisma
🧪  Tank     — Tester        Jest, integration tests
📋  Scribe   — (silent)      Memory, decisions, session logs

## Human Team Members

- **Sarah** — Senior Backend Engineer
- **Jamal** — Frontend Lead
```

### `routing.md`

Controls which agent gets which work:

```markdown
# Routing Rules

**Frontend changes** → Trinity
**Backend API work** → Morpheus
**Database migrations** → Morpheus
**Test writing** → Tank
**Architecture decisions** → Neo
**Backend architecture decisions** → Sarah (human)
```

### `decisions.md`

Append-only log of architectural decisions. Agents read this before every task:

```markdown
### 2025-07-15: Use Zod for API validation
**By:** Morpheus
**What:** All API input validation uses Zod schemas
**Why:** Type-safe, composable, generates TypeScript types
```

### `directives.md`

Permanent rules agents always follow:

```markdown
- Always use TypeScript strict mode
- No any/unknown casts
- All database queries through Prisma, no raw SQL
```

---

## Resolution Order

When Squad starts, it looks for `.squad/` in this order:

1. Current directory (`./.squad/`)
2. Parent directories (walk up to project root)

First match wins. Squad never resolves a squad from your user profile: outside a
project (no `.squad/` in the directory tree) state commands such as `lemmings status`,
`lemmings doctor` and `lemmings cast` fail with `No squad in this directory` — run
`lemmings init` in the project first.

---

## Environment Variables

| Variable | Purpose | Values |
|----------|---------|--------|
| `SQUAD_CLIENT` | Detected client platform | `cli`, `vscode` |
| `COPILOT_TOKEN` | Copilot auth token (SDK usage) | Token string |
| `SQUAD_CONTEXT_WARNING_THRESHOLD` | Interactive-shell context utilization warning threshold | Fraction greater than `0` and at most `1` (default: `0.8`) |
| `SQUAD_EXPERIMENTAL_BACKEND` | Opt in to the 11 experimental `squad_backend_*` MCP tools in `lemmings state-mcp` | `1` |
| `SQUAD_BACKEND_URL` | External `/v1/conversations` server URL read by `lemmings state-mcp` when experimental backend tools are enabled (does not by itself enable the `squad_backend_*` tools; SDK callers must pass `baseUrl` explicitly to `createSquadBackend` / `DurableHttpSquadBackend`) | `https://` URL (`http://` only for localhost) |
| `SQUAD_BACKEND_TOKEN` | Optional bearer token read by `lemmings state-mcp` alongside `SQUAD_BACKEND_URL` (SDK callers must pass `token` explicitly) | Token string |

---

---

## Troubleshooting with `lemmings doctor`

When something isn't working, run:

```bash
lemmings doctor
```

This performs a comprehensive diagnostic check of your Squad setup, validating:

- `.squad/` directory structure
- Required configuration files (team.md, routing.md, etc.)
- Agent definitions and capabilities
- File permissions and integrity
- Integration with GitHub and Copilot

### Usage Examples

```bash
# Run diagnostics on the current project
lemmings doctor

# Quick check after upgrading Squad
lemmings upgrade && lemmings doctor

# Verify setup after cloning a repo with a squad
git clone my-project && cd my-project && lemmings doctor
```

### Example Output

```
✓ .squad/ directory exists
✓ team.md is readable and valid
✓ 4 agents registered
⚠ skills/ directory is empty — consider adding documentation
✓ .gitattributes rules applied
```

The doctor always exits cleanly (no error code) because it's a diagnostic tool, not a gate. Use it to troubleshoot setup issues, validate team state, or run before opening an issue on GitHub.

---

## Version Management

```bash
lemmings --version
```

To update a linked checkout, update its source and rebuild both workspaces. Do not install the upstream npm package to update this fork.

---

## See Also

- [SDK Reference](./sdk.md) — Programmatic API
- [Recipes & Advanced Scenarios](../cookbook/recipes.md) — Prompt-driven cookbook
- [Adding Squad to an Existing Repo](../scenarios/existing-repo.md) — Getting started walkthrough
