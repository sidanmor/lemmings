---
title: Using Lemmings across clients
description: Set up one Lemmings team in GitHub Copilot, Claude Code, Kiro, OpenCode, Cursor, OpenAI Codex, or Google Antigravity.
---

# Using Lemmings across clients

After [linking the Lemmings CLI](../get-started/installation.md), run `lemmings init --client ...` in your project to prepare your chosen client. Both the CLI and the public Copilot agent are `lemmings`; Copilot displays the agent as **Lemmings**. Other clients keep their existing `squad` selectors and managed paths.

One `.squad/` team projects into multiple client hosts without changing the underlying team state or backend contract. Programmatic host projections live in `@bradygaster/squad-sdk/client` (with `@bradygaster/squad-sdk/clients` kept as a deprecated alias).

## Quick commands

```bash
lemmings init --client copilot
lemmings init --client claude
lemmings init --client kiro
lemmings init --client opencode
lemmings init --client cursor
lemmings init --client codex
lemmings init --client antigravity
lemmings init --client all
```

For an existing repo:

```bash
lemmings upgrade --client copilot,claude,cursor
```

To refresh the configured hosts' files without a full upgrade, for example after you edit `.squad/routing.md` (Claude Code member subagent descriptions are built from it):

```bash
lemmings client sync
```

## What each adapter generates

| Client (`ClientId`) | Generated files |
|---|---|
| GitHub Copilot (`copilot`) | `.github/agents/lemmings.agent.md` plus `.mcp.json` |
| Claude Code (`claude`) | `.claude/agents/squad.md`, `.mcp.json`, `CLAUDE.md` managed block, `.gitignore` block for `.claude/worktrees/` |
| Kiro (`kiro`) | `.kiro/steering/squad.md` (`inclusion: manual`), `.kiro/agents/squad.json`, `.kiro/settings/mcp.json` |
| OpenCode (`opencode`) | `.opencode/agent/squad.md`, `opencode.json` |
| Cursor (`cursor`) | `.cursor/agents/squad.md`, `.cursor/rules/squad.mdc` (`alwaysApply: false`), `.cursor/mcp.json` |
| OpenAI Codex (`codex`) | `.codex/agents/squad.toml` (Codex custom agent with `developer_instructions`), `AGENTS.md` (short pointer block), `.codex/config.toml` (`[mcp_servers.squad_state]`) |
| Google Antigravity (`antigravity`) | `.agents/agents/squad.md` (with `squad_state` MCP server in frontmatter), `GEMINI.md` (pointer block) |

Fresh setup defaults to shared Super Agents. Every working/support peer receives the
full identical `.squad/shared-instructions.md` baseline materialized from
`SUPER_AGENT_CHARTER`, even in lightweight prompts. Names are addresses, not jobs;
expertise is context, not permanent exclusion. Each host projects the coordinator
and invokes available peers using its actual agent/tools interface. Host messaging,
permission and model limitations remain real; do not fabricate unsupported tools.

Coordination, Scribe, Ralph, RAI review and verification are temporary assignments.
Use one accountable owner per concrete task and independent non-author review.
Rejected artifact authors cannot revise, advise or pair; the rejecting reviewer
cannot implement the immediate revision. Reassign and obtain independent rereview.
`@copilot` remains external asynchronous GitHub execution, not a local peer.

Existing unmarked role teams retain their identities and history on upgrade. Explicit
legacy setup uses `lemmings init --roles`; existing-local-team migration uses
`lemmings upgrade --shared-agents --dry-run`, then `lemmings upgrade --shared-agents`
after inspecting the preview with a CLI build supporting that flag. Refresh client
projections and restart the host afterward. Role-specific casting examples apply
only to explicit legacy mode.

## GitHub Copilot walkthrough

1. Run `lemmings init --client copilot`.
2. Verify `.github/agents/lemmings.agent.md` exists.
3. Run `copilot --agent lemmings`, use `/agent lemmings` in an open Copilot CLI session, or select **Lemmings** in VS Code's Copilot Chat.

The public Copilot entry rename does not rename `.squad/`, SDK APIs or packages,
`/squad` workflow commands, or MCP identifiers such as `squad_state`. Claude Code
still uses `--agent squad`; the Claude plugin still uses `squad:squad`.

## Claude Code walkthrough

> To use the Squad plugin for Claude Code instead (no `.mcp.json` approval, no `--mcp-config`), see [Squad for Claude Code (plugin)](../features/claude-code-plugin.md).

1. Run `lemmings init --client claude`.
2. Open `.claude/agents/squad.md` to inspect the coordinator prompt.
3. Confirm `.mcp.json` contains `squad_state` and `.gitignore` contains the managed `.claude/worktrees/` block.
4. Check `CLAUDE.md` for the managed Squad marker block (`<!-- squad:begin ... -->` / `<!-- squad:end -->`); your notes outside the block are preserved.
5. Run `claude --agent squad --mcp-config .mcp.json` or delegate to the `squad` subagent. Claude Code does not load project-scoped `.mcp.json` servers until they are approved (`claude mcp list` shows `squad_state … Pending approval`); approve them once interactively, or always pass the config explicitly. **Headless runs (`claude -p …`, CI, scripts) must pass `--mcp-config .mcp.json`:** without it the coordinator has no `squad_state_*` tools, falls back to reading `.squad/team.md` directly, and halts on the state-backend handshake for `orphan` / `two-layer` backends. Squad deliberately does not write `enableAllProjectMcpServers: true` into `.claude/settings.json` for you.

## Kiro walkthrough

1. Run `lemmings init --client kiro`.
2. Verify `.kiro/steering/squad.md` (`inclusion: manual`) and `.kiro/agents/squad.json` (pointing at `file://../steering/squad.md`) were created.
3. Confirm `.kiro/settings/mcp.json` contains the additive `squad_state` entry.
4. Open the repo in Kiro and select the generated `squad` agent; manual steering inclusion keeps non-Squad sessions clean while loading the coordinator prompt when `squad` is active.

## OpenCode walkthrough

1. Run `lemmings init --client opencode`.
2. Verify `.opencode/agent/squad.md` exists (`mode: primary`).
3. Check `opencode.json` for the local `mcp.squad_state` entry. With a linked checkout, its command invokes the project's managed Node launcher; keep the generated arguments intact.
4. Invoke Squad with `@squad` or the host `task` flow.

## Cursor walkthrough

1. Run `lemmings init --client cursor`.
2. Verify `.cursor/agents/squad.md`, `.cursor/rules/squad.mdc` (`alwaysApply: false`), and `.cursor/mcp.json` exist.
3. Open Cursor and select the `squad` agent (or invoke the rule on demand without forcing coordinator instructions into unrelated chats).
4. Let the coordinator route work from there.

## Codex walkthrough

1. Run `lemmings init --client codex`.
2. Verify `.codex/agents/squad.toml` defines the `squad` custom agent (`name`, `description`, `developer_instructions`), `AGENTS.md` contains the short discovery pointer block (`<!-- squad:begin:codex ... -->`), and `.codex/config.toml` has `[mcp_servers.squad_state]`. Keeping full coordinator instructions in `.codex/agents/squad.toml` prevents other tools that auto-load `AGENTS.md` from being flooded.
3. Mark the project trusted in your Codex home config (use the full path, not an 8.3 short path).
4. Start `codex` in the repo; the coordinator assigns scoped work to available peers.

## Antigravity walkthrough

1. Run `lemmings init --client antigravity`.
2. Verify `.agents/agents/squad.md` (which declares the `squad_state` MCP server in its YAML frontmatter under `mcpServers:`) and the `GEMINI.md` pointer block.
3. Run `agy --agent squad` (dismiss the first-run verbosity banner with Esc).
4. Quota is per model: if one model is exhausted, start with another via `--model`.

## Troubleshooting

- **Wrong CLI:** use `lemmings --version` to check the linked fork executable. The upstream `squad` command is separate.
- **Cursor:** run `cursor-agent mcp enable squad_state` once so the generated MCP server is approved.
- **Models:** each host needs its own model access (a Copilot license covers Copilot and, through the GitHub Copilot provider, OpenCode; Kiro, Antigravity and Cursor need their own sign-in).

## Polyglot repo walkthrough

If you want one repo to work across all 7 hosts, either:

```bash
lemmings init --client all
```

or incrementally:

```bash
lemmings upgrade --client copilot,claude,cursor
```

Squad persists only canonical client ids in `.squad/config.json`:

```json
{
  "clients": ["copilot", "claude", "cursor"]
}
```

That list is projection metadata only, validated by `normalizeClientIds()` and `assertPortableClients()` from `@bradygaster/squad-sdk/client`. It never carries secrets, machine paths, URLs, thread ids, lease tokens, or checkpoint state.

## Why the merge behavior and rollback matter

Every client adapter uses additive config merging for shared JSON and TOML files (`.mcp.json`, `.kiro/settings/mcp.json`, `opencode.json` / `opencode.jsonc`, `.cursor/mcp.json`, and `.codex/config.toml`). Existing MCP servers, formatting, line endings, and top-level settings are preserved, and malformed config (or `opencode.jsonc` files with comments) is refused instead of overwritten.

To remove a client projection and restore shared files (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.gitignore`, and shared MCP configs) byte-for-byte outside Squad's managed sections, call `uninstallClients`:

```ts
import { uninstallClients } from '@bradygaster/squad-sdk/client';

uninstallClients(['claude', 'codex'], {
  root: process.cwd(),
  mcp: { command: 'lemmings', args: ['state-mcp'] },
});
```

## Static team config vs. mutable runtime state

Across all 7 hosts, the generated coordinator prompt enforces a strict boundary:

- **Mutable runtime state** uses the configured governed mechanism. Local filesystem
  operations are valid for local state. Non-local backends require their runtime
  bridge (`squad_decide`, `squad_state_*`, `memory.*` when available). Missing required
  tools are reported, never bypassed with invented persistence or backend switching.
- **Static team configuration** uses authorized workspace edits and CLI commands.
  Legacy role casting (`lemmings cast --name <Name> --role "<Role>"`) applies only
  to explicit role teams. Registry/history changes use the existing atomic
  `commitCastingRegistryPair` mechanism, never standalone pair edits.

Read-only investigations and plan-only requests can finish with evidence and no files,
issues, decisions, logs or background mutations. Shared project skills merge
`.squad` > `.github` > `.copilot` > `.claude` > `.agents`, normalized case-insensitive
name deduplication and non-reparse one-level traversal. External host/plugin skill
catalogs are not replaced by this project resolver. `.squad-templates/` is the
managed source; host and plugin outputs are generated mirrors.

## Read next

- [Squad 2.0 architecture](../concepts/squad-2-0-architecture.md)
- [Client compatibility](./client-compatibility.md)
- [Upgrading Squad](./upgrading.md)
- [SDK Reference](../reference/sdk.md)
