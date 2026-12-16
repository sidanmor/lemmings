---
title: Recorded Objectives
description: Debug recorded work, propose acceptance contracts, compare alternatives, run regression suites, and export redacted evidence.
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

## Interactive debugger

```shell
lemmings objective report parser-fix --format html --out parser-debugger.html
```

Open the resulting file in a browser. The self-contained debugger supports
search and event filtering, assignment activity, evidence, review outcomes,
acceptance results and objective-wide usage. It requires no server, network
access or model call. It does not invent per-peer costs from aggregate usage.
The debugger applies the same best-effort redaction and transcript omissions
as evidence bundles; inspect it before sharing. JSON and Markdown reports
remain **raw local records**. `--out` creates a new file and refuses
to overwrite an existing file or traverse symbolic links/junctions.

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

Use `resume <id> --recover-changed` to opt into conservative input revalidation
instead of a full restart. It is mutually exclusive with `--restart-changed`.
Only completed assignments with verifiable matching input evidence are eligible
for reuse. Unknown or affected work is rerun; synthesis, independent review and
acceptance checks always run again. This is not permission to replay externally
visible side effects. Original edit-scope baselines, cumulative budget ceilings
and reviewer lockouts still apply. Legacy checkpoints without input provenance
do not gain trusted provenance just because recovery was requested.

Ordinary tool-enabled assignments conservatively rerun when recovery cannot
prove their inputs; a peer's self-reported file list is never trusted.
For explicitly restricted investigations, repeat `--read-only-file <path>` to
expose only a scheduler-owned reader for those exact files, with no shell or
edit tools. Recorded actual reads can then establish narrow input provenance:
changing one input invalidates its readers and dependents, not unrelated work.
Repeat the same read-only file scope when resuming. Missing, unsupported or
uncertain provenance still forces reruns. This is not OS-level confinement.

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

## Spec-to-contract builder

```shell
lemmings objective contract feature-spec.md --out draft.json
lemmings objective approve-contract draft.json --out contract.json
lemmings objective run "Implement the feature" --contract contract.json
```

The builder supplies the spec and, when available, `package.json` to fresh
read-only peers. They have no filesystem, shell or external tools; generation
cannot execute suggested commands. It uses at most two concurrent peers,
120 seconds and 50,000 reported tokens. `--model` explicitly selects a model.
The proposal is recorded separately under an automatically generated
`contract-...` objective ID.

A draft contains the specification's SHA-256 and a proposed contract with
explicit edit boundaries and nonempty criteria. Review test commands, paths,
assumptions and human decisions before approving. The approval command displays
the exact draft and requires a fresh interactive `approve <digest>` response.
Only then does it write a normal executable contract. Passing an unapproved
draft directly to `run --contract` fails validation. Manually authored contracts
keep their existing behavior; draft approval is a workflow gate, not a signature
or a replacement for command permissions.

## Competing solutions and regression suites

An arena runs one case with at least two alternatives. A lab runs a matrix of
cases and configurations. Both use a manifest:

```json
{
  "schema": "lemmings-experiment/v1",
  "kind": "arena",
  "cases": [
    {
      "id": "parser",
      "objective": "Implement the parser behavior in the specification",
      "contract": {
        "allowedEditPaths": ["src/parser.ts", "test/parser.test.ts"],
        "criteria": [
          {
            "id": "tests",
            "kind": "command",
            "command": "node",
            "args": ["node_modules/vitest/vitest.mjs", "run", "test/parser.test.ts"]
          }
        ]
      }
    }
  ],
  "configurations": [
    {
      "id": "small-change",
      "approach": "Prefer a minimal change to the existing parser",
      "maxPeers": 2,
      "maxDurationMs": 120000,
      "maxTokens": 50000
    },
    {
      "id": "table-driven",
      "approach": "Consider a table-driven parser",
      "maxPeers": 2,
      "maxDurationMs": 120000,
      "maxTokens": 50000
    }
  ]
}
```

```shell
lemmings objective arena alternatives.json --id parser-arena
lemmings objective lab regression-suite.json --id parser-regression
```

For a lab, set `kind` to `lab` and add the cases/configurations to compare.
Each configuration requires a duration ceiling and a token or estimated-cost
ceiling; `model` is optional and explicit. At most 100 case/configuration pairs
are accepted. Each case must have at least one acceptance criterion; human
criteria still require separate fresh approval for every run.

The CLI previews the complete manifest, number of runs and comparison allowance
and requires interactive approval before starting. There are no scheduled runs
or automatic replays. Commit intended inputs first and keep the workspace clean:
every alternative starts from the same commit in its own detached Git worktree.
Changes, generated files and run IDs are disjoint. Execution is sequential to
avoid silently multiplying concurrent resource use. Dependencies are not
installed or copied automatically: allow the required setup commands explicitly
in each worktree before its checks can pass.

An arena then uses fresh tool-disabled peers to compare acceptance results,
review evidence and bounded, revalidated changed-file contents. Omitted large
or binary artifacts are explicitly marked as not inspected. Comparison has its own
120-second/50,000-token allowance, separate from alternative budgets, and is
itself independently reviewed. A recommendation never merges or applies a
winner. A lab adds no paid comparison; its report summarizes success rates,
tokens, estimated costs, elapsed time and review rejection outcomes by
configuration. Missing consumption or unknown pricing is reported as unknown
(`null`), not as zero.

Progress and the final report are persisted under
`.squad/objectives/experiments/<id>/report.json`; per-run checkpoints remain in
`.squad/objectives/`. Failed cases are retained and make the CLI fail after
printing the report. Later approved cases still run after an individual case
fails, unless the experiment is cancelled. Interrupted experiments retain completed results but do
not automatically restart or retry side effects. Reports contain raw local
evidence. Worktrees are retained, including after failure, for inspection and
manual cleanup with `git worktree remove <path>` once no longer needed.

**Worktrees are not a security sandbox:** they share Git metadata, host access
and the caller's permissions. Normal tool and command approval still applies.
Acceptance commands must not assume the invoking checkout's `node_modules`
exists in an alternative.

## Share-safe evidence bundles

```shell
lemmings objective bundle parser-fix
lemmings objective bundle parser-fix --redact "internal-project-name" --out evidence.json
```

Without `--out`, the command only prints the redacted preview, replacement
counts, warning and export digest; it starts no agents. Raw transcripts are
omitted by default. Bundles retain the objective, changed paths, acceptance and
review outcomes, reported usage, result and unresolved failure/risk evidence.
Workspace roots, common credential patterns and repeated `--redact` literals
are redacted. Literals are not interpreted as regular expressions.

With `--out`, inspect the full preview and type the exact interactive
`approve <digest>` response before a new file is written. The digest covers the
exact exported serialization, so the preview and export cannot silently differ.
Existing output files are never overwritten.

**Redaction is best-effort, not a guarantee of secret removal.** Review the
entire preview, add sensitive literals and repeat the preview as needed. This
feature does not publish or upload the bundle anywhere.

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
