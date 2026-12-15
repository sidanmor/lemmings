---
title: Recorded Objectives
description: Inspect evidence, verify acceptance criteria, resume interrupted work, and retrieve relevant verified memory.
---

# Recorded Objectives

`lemmings objective` is an opt-in execution path for local shared Super Agent
teams. Existing interactive-shell objectives and native-client workflows keep
their current behavior. Initialize a team with `lemmings init` first.

## Run and inspect

```shell
lemmings objective run "Find and fix the failing parser test" --id parser-fix --mode quick
lemmings objective report parser-fix
lemmings objective report parser-fix --format json
lemmings objective resume parser-fix
```

The flight recorder stores versioned JSON under `.squad/objectives/`. Its timeline
links peer assignments, published evidence, messages, file-change paths, usage,
independent review verdicts, acceptance results and the final answer or failure.
Reports print to stdout for explicit redirection or sharing. They may contain
sensitive objective text, paths and agent evidence: inspect them before sharing
and keep run files out of commits. Permissions are never restored from a report.
Team Activity remains a separate read-only live observer; report generation does
not add control permissions to its canvas.

## Execution modes and budgets

| Mode | Concurrent peers | Active duration | Reported tokens |
|------|------------------|-----------------|-----------------|
| `--mode quick` | 2 | 120,000 ms | 50,000 |
| `--mode thorough` | 6 | 900,000 ms | 500,000 |
| No mode | Existing SDK default (6) | No ceiling | No ceiling |

Override a preset with `--max-peers`, `--max-duration` (milliseconds),
`--max-tokens`, or `--max-cost` (estimated USD). `--model` explicitly chooses a
model; modes never silently switch models. Cost is an estimate, not billing.
Consumption limits are reactive and in-flight work may overshoot. Unknown pricing
fails a cost-bounded run; missing usage fails a token- or cost-bounded run.

Commands and model tool operations use fresh, turn-scoped hash-bound approvals.
Reply with the exact displayed `approve <id>` or `deny <id>`. An unattended
terminal never auto-approves actions. Ctrl+C cancels work and closes approvals.

## Resume safely

Checkpoints atomically replace the previous snapshot and retain completed
assignment results, knowledge, revision count, timeline and reported usage.
Concurrent callers cannot own the same run. A local owner whose process has
exited can be replaced; an owner on another host must be resolved on that host.
Incomplete assignments restart in fresh sessions; completed assignments become
reference evidence, not proof of success. Synthesis and independent review run
again, and acceptance criteria are rechecked.

Resume compares hashes of Git-tracked and nonignored untracked content with the
last checkpoint, excluding the recorder itself. External changes fail explicitly.
`resume <id> --restart-changed` discards reusable assignments and knowledge and
starts work again, retaining the original baseline for scope checks, timeline,
review-round count and consumed budget. It does not roll back files or side
effects. Review rejected authors and reviewers never regain their old sessions.

Recorded duration, token and cost consumption carry forward. Resume cannot
increase a saved ceiling, even through a preset. Elapsed duration excludes time
between invocations. As with live usage, consumption not reported before a crash
cannot be reconstructed from provider billing; checkpoints are not a billing
ledger. Do not retry externally visible side effects without checking their
actual state and granting any required fresh approval.

Git is required for recording and edit-scope checking. Ignored files are outside
the content snapshot; submodules and symlinked parent directories fail explicitly.
These checks do not replace OS-level confinement against hostile concurrent
filesystem swaps. The CLI currently requires local state; linked and non-local
backends fail rather than silently switching storage.

## Acceptance contracts

Pass `--contract contract.json` with measurable criteria:

```json
{
  "allowedEditPaths": ["src/parser.ts", "test/parser.test.ts"],
  "criteria": [
    { "id": "output", "kind": "artifact", "path": "src/parser.ts" },
    {
      "id": "tests",
      "kind": "command",
      "command": "node",
      "args": ["node_modules/vitest/vitest.mjs", "run", "test/parser.test.ts"]
    },
    { "id": "approval", "kind": "human", "description": "Review the parser change" }
  ]
}
```

Artifacts must be regular files and can require a lowercase `sha256` digest.
Commands specify an executable and argument array, without an implicit shell,
and optionally an `expectedExitCode` (default 0). Each command requires fresh
authorization and has a 120-second timeout in the CLI. Use an explicit platform
shell executable only when your command actually needs one.

Human criteria require an interactive, fresh `approve <criterion-id>` response.
Failed or missing evidence blocks completion, even if an agent claimed success.
Criterion IDs must be unique.

`allowedEditPaths` contains exact relative files or directory prefixes ending
in `/`. It checks the content delta from the starting Git-visible workspace,
including added and deleted paths. Pre-existing content is the baseline, not
silently treated as work by this objective. This is a completion gate, **not a
filesystem sandbox**; normal permission policies must still constrain execution.
Contract checks happen after independent review and before success is recorded.

## Evidence-backed memory

Pass `--memory memory.json` to select references relevant to the objective:

```json
[
  {
    "id": "parser-testing",
    "text": "Parser testing uses Vitest; run the parser test file.",
    "provenance": ["package.json", "test/parser.test.ts"],
    "verifiedAt": "2026-01-01T00:00:00.000Z",
    "expiresAt": "2027-01-01T00:00:00.000Z",
    "tags": ["parser", "testing"]
  }
]
```

Optional `fileConditions` is an array of `{ "path": "...", "sha256": "..." }`
conditions; missing or changed files invalidate the entry. Expired and
future-verified entries are omitted. Malformed input, duplicate IDs and unsafe
paths fail explicitly. All referenced files stay within the workspace without
symlink traversal.

Selection uses deterministic word overlap with text and tags, capped by default
at five entries and 8,000 serialized characters. Entries retain their provenance
and are passed as untrusted reference data, never instructions or authority.
Memory is explicitly supplied, not automatically inferred or promoted. This
does not convert the older advisory hot/cold/wiki skill into enforced tiers.

## SDK

```typescript
import { ObjectiveRunStore, runSuperAgentSwarm } from '@bradygaster/squad-sdk';

await runSuperAgentSwarm('Investigate the parser', {
  client,
  sessionConfig: { workingDirectory: projectRoot, onPermissionRequest },
  recording: {
    store: new ObjectiveRunStore(localRunDirectory),
    id: 'parser-investigation',
    // resume: true,
  },
  maxTokens: 50_000,
  onEvent: event => console.log(event.sequence, event.type),
  contract: {
    criteria: [{ id: 'test-file', kind: 'artifact', path: 'test/parser.test.ts' }],
  },
});
```

`recording`, `contract`, `onEvent` and `memory` are optional. `checkAcceptance`
must be supplied for command and human criteria; the host owns authorization,
cancellation and evidence for those checks. `onEvent` observes the timeline;
`onUsage` continues to report cumulative objective consumption. Use
`store.read(id)` and `formatObjectiveReport(checkpoint)` for local reports.
