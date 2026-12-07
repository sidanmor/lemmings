# Choose your interface
Use the `lemmings` CLI for the fork's shell, setup, and diagnostics. The public Copilot agent is also `lemmings` (displayed as **Lemmings**). Team state remains in `.squad/`.

---
## Try this:
```bash
# Day-to-day work with your squad
copilot --agent lemmings
# Setup and diagnostics
lemmings init
lemmings doctor
```

---
## What are the ways to use Squad?
Squad runs in multiple modes and across multiple platforms:
### GitHub Copilot CLI (`copilot` command)
The conversational terminal interface. Powered by the GitHub Copilot CLI, this is the recommended way to work with Squad day-to-day.
```bash
copilot --agent lemmings
```
Reads `.squad/` and uses `.github/agents/lemmings.agent.md` to coordinate your team. In an open Copilot CLI session, use `/agent lemmings`. Full feature set — sub-agent spawning, per-spawn model selection, background execution, SQL tools, parallel fan-out.
### VS Code (GitHub Copilot in the editor)
Squad works identically in VS Code through GitHub Copilot. Same `.squad/` directory, same agents, same decisions. Full file access, parallel execution, MCP tool inheritance. See [Squad in VS Code](../features/vscode.md) for details.
### Lemmings CLI (`lemmings` command)
Run `lemmings` by itself for the conversational shell, or use a subcommand for setup, diagnostics, and automation.
```bash
# Setup
lemmings init
# Validation
lemmings doctor
# Monitoring
lemmings watch
# Observability
lemmings aspire
```
See [CLI Reference](../reference/cli.md) for all commands.
### SDK (`@bradygaster/squad-sdk`)
Programmatic access for building tools on top of Squad. Typed APIs, routing config, agent lifecycle hooks.
```bash
npm install @bradygaster/squad-sdk
```
```typescript
import { resolveSquad, loadConfig, SquadCoordinator } from '@bradygaster/squad-sdk';
```
See [SDK Reference](../reference/sdk.md) for the complete API.
### Copilot Coding Agent (`@copilot`)
Background GitHub automation that picks up labeled issues and opens draft PRs. Works across your organization with human-defined guardrails. Issue gets labeled → agent picks it up → PR gets opened → human reviews.
See [Copilot Coding Agent](../features/copilot-coding-agent.md) for setup.

---
## Which should I use?

| You want to... | Use | Why |
|----------------|-----|-----|
| **Work with your squad day-to-day** | **GitHub Copilot CLI** or **VS Code** | Conversational interface, full agent spawning, parallel execution. Most natural way to collaborate with your team. |
| **Set up Lemmings in a new repo** | **CLI** (`lemmings init`) | Initializes `.squad/` and client configuration. |
| **Check the setup** | **CLI** (`lemmings doctor`) | Validates directory structure, agents, configuration integrity. |
| **Monitor work 24/7** | **CLI** (`lemmings watch`) | Persistent polling for new issues, auto-triage, agent assignment. |
| **View OpenTelemetry traces** | **CLI** (`lemmings aspire`) | Launches Aspire dashboard for observability. |
| **Process approved issues in the background** | **Copilot Coding Agent** | GitHub Actions workflow watches for labeled issues and dispatches `@copilot`. |
| **Build tools on top of Squad** | **SDK** | Typed APIs, configuration loading, agent lifecycle hooks. |

---
## Feature availability matrix
Not every feature works everywhere. Here's what's available where:

| Feature | GitHub Copilot CLI | VS Code | Lemmings CLI | SDK |
|---------|:------------------:|:-------:|:---------:|:---:|
| Agent spawning | ✅ | ✅ | ✅ | ✅ |
| Ralph / work monitoring | ✅ | ✅ | ✅ (`lemmings watch`) | ✅ |
| Per-spawn model selection | ✅ | ⚠️ (session model only) | ✅ | ✅ |
| Background execution | ✅ | ⚠️ (parallel sync) | ✅ | ✅ |
| SQL tool | ✅ | ❌ | ✅ | ✅ |
| Aspire dashboard | ❌ | ❌ | ✅ | ❌ |
| `lemmings doctor` diagnostics | ❌ | ❌ | ✅ | ✅ |
| Issue assignment to `@copilot` | ❌ | ❌ | ✅ (setup) | ❌ |

**Legend:**

- ✅ Fully supported
- ⚠️ Limited or constrained
- ❌ Not available
For a detailed breakdown of VS Code constraints and CLI parity, see [Client Compatibility Matrix](../scenarios/client-compatibility.md).

---
## Common workflows
### "I use GitHub Copilot CLI for everything"
```bash
# Terminal 1: Work with Squad
copilot --agent lemmings
# The coordinator can use the fork CLI (lemmings doctor, lemmings watch).
```
The Copilot coordinator and the Lemmings CLI use the same project state.
### Monitor issues in one terminal and use Copilot in another
```bash
# Terminal 1: Monitoring (persistent)
lemmings watch --interval 10
# Terminal 2: Work with Squad
copilot --agent lemmings
```
Keep Ralph monitoring issues in the background while you work conversationally.
### Use VS Code for coding and Lemmings for setup
```bash
# One-time setup
lemmings init
lemmings doctor
# Open VS Code, select Lemmings from agent picker
# Same .squad/ directory, same team
```
Initialize with CLI, work in VS Code.

---
## See also
- [Installation](installation.md) — Link Lemmings and initialize a project for VS Code
- [First Session](first-session.md) — Get started with your first Squad conversation
- [Client Compatibility Matrix](../scenarios/client-compatibility.md) — Full feature comparison across platforms
- [CLI Reference](../reference/cli.md) — Lemmings CLI commands
- [Squad in VS Code](../features/vscode.md) — VS Code-specific guidance
- [SDK Reference](../reference/sdk.md) — Programmatic API
