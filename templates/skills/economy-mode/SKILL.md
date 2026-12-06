---
name: "economy-mode"
description: "Shifts Layer 3 model selection to cost-optimized alternatives when economy mode is active."
domain: "model-selection"
confidence: "low"
source: "manual"
---

## SCOPE

✅ THIS SKILL PRODUCES:
- A modified Layer 3 model selection table applied when economy mode is active
- `economyMode: true` written to `.squad/config.json` when activated persistently
- Spawn acknowledgments with `💰` indicator when economy mode is active

❌ THIS SKILL DOES NOT PRODUCE:
- Code, tests, or documentation
- Cost reports or billing artifacts
- Changes to Layer 0, Layer 1, or Layer 2 resolution (user intent always wins)

## Context

Economy mode changes task-aware automatic model selection only. It does not override
the current explicit request, current-session directive, saved model configuration
or charter preference. Use the highest-precedence project model-selection skill:
`.squad` > `.github` > `.copilot` > `.claude` > `.agents`, normalized case-insensitive
name deduplication, one-level traversal without symlinks or reparse points.
The common `.squad/shared-instructions.md` baseline is materialized from
`SUPER_AGENT_CHARTER`; every working/support peer keeps it. Models, effort and context
configuration never become permanent domain ceilings.

Use this skill when the user wants to reduce costs across an entire session or permanently, without manually specifying models for each agent.

## Activation Methods

| Method | How |
|--------|-----|
| Session phrase | "use economy mode", "save costs", "go cheap", "reduce costs" |
| Persistent config | `"economyMode": true` or `"modelProfile": "economy"` in `.squad/config.json` |
| CLI flag | `lemmings --economy` |

**Deactivation:** "turn off economy mode", "disable economy mode", or remove `economyMode` from `config.json`.

## Economy Model Selection Table

Economy mode is the opt-in `economy` quality profile. The default is `quality-first`. When economy mode is **active**, Layer 3 auto-selection uses this table instead of the normal defaults:

| Task Output | Normal Mode (`quality-first`) | Economy Mode |
|-------------|-------------|--------------|
| Writing code (implementation, refactoring, bug fixes) | `claude-sonnet-5.5` | `gpt-5.6-luna` |
| Writing prompts or agent designs | `claude-sonnet-5.5` | `gpt-5.6-luna` |
| Docs, planning, triage, research | `claude-sonnet-5.5` (research: `claude-opus-5.5`) | `gpt-5.6-luna` |
| Visual/design work requiring image analysis | `claude-opus-5.5` | `claude-sonnet-5.5` |
| Architecture, code review, verification, security audits | `claude-opus-5.5` | `claude-sonnet-5.5` |
| Mechanical file tasks, including accepted decision curation | `claude-haiku-5.5` | `gpt-5.6-luna` |

**Prefer `gpt-5.6-luna`** for all economy-mode tasks where cost is the priority. Cost ceilings (`maxCategory`) still apply. If the live model list does not include a mapped model, selection moves forward through its tier's fallback chain.

## AGENT WORKFLOW

### On Session Start

1. READ `.squad/config.json`
2. CHECK for `economyMode: true` — if present, activate economy mode for the session
3. STORE economy mode state in session context

### On User Phrase Trigger

**Session-only (no config change):** "use economy mode", "save costs", "go cheap"

1. SET economy mode active for this session
2. ACKNOWLEDGE: `✅ Economy mode active — using cost-optimized models this session. (Layer 0 and Layer 2 preferences still apply)`

**Persistent:** "always use economy mode", "save economy mode"

1. WRITE `economyMode: true` to `.squad/config.json` (merge, don't overwrite other fields)
2. ACKNOWLEDGE: `✅ Economy mode saved — cost-optimized models will be used until disabled.`

### On Every Agent Spawn (Economy Mode Active)

1. CHECK the current explicit per-spawn request, then current-session directive.
2. CHECK agentModelOverrides, then defaultModel. Economy mode never overrides these.
3. CHECK Layer 2 (charter preference) — if set, use that. Economy mode does NOT override charter preferences.
4. APPLY economy table at Layer 3 instead of normal table.
5. INCLUDE `💰` in spawn acknowledgment: `🔧 {Name} ({model} · 💰 economy) — {task}`

### On Deactivation

**Trigger phrases:** "turn off economy mode", "disable economy mode", "use normal models"

1. REMOVE `economyMode` from `.squad/config.json` (if it was persisted)
2. CLEAR session economy mode state
3. ACKNOWLEDGE: `✅ Economy mode disabled — returning to standard model selection.`

### STOP

After updating economy mode state and including the `💰` indicator in spawn acknowledgments, this skill is done. Do NOT:
- Change Layer 0, Layer 1, or Layer 2 model choices
- Override charter-specified models
- Generate cost reports or comparisons
- Fall back to premium models via economy mode (economy mode never bumps UP)

## Config Schema

`.squad/config.json` economy-related fields:

```json
{
  "version": 1,
  "economyMode": true
}
```

- `economyMode` — when `true`, Layer 3 uses the economy table. Optional; absent = economy mode off. An explicit `economyMode: false` option cancels a persisted `modelProfile: "economy"`.
- Combines with `defaultModel` and `agentModelOverrides` — Layer 0 always wins.

## Anti-Patterns

- **Don't override Layer 0 in economy mode.** If the user set `defaultModel: "claude-opus-5.5"`, they want quality. Economy mode only affects Layer 3 auto-selection.
- **Don't silently apply economy mode.** Always acknowledge when activated or deactivated.
- **Don't treat economy mode as permanent by default.** Session phrases activate session-only; only "always" or `config.json` persist it.
- **Don't bump premium tasks down too far.** Visual, architecture, and security work shifts from premium to standard in economy mode — it does NOT go to fast/cheap models.
