# Squad Governance

This file applies `.squad/shared-instructions.md` to temporary assignments in the marked
shared team. `SUPER_AGENT_CHARTER` is the canonical common policy; this file does not
introduce a competing capability contract. Repository-wide merge requirements remain
in `.github/PR_REQUIREMENTS.md`. Historic specialist decisions remain evidence, not
authority to restore permanent capability exclusions.

## Accountable Ownership

1. Every concrete task has exactly one accountable owner selected through `.squad/routing.md`.
2. That assignment owns the recommendation, implementation, evidence, and handoff.
3. Contributors and reviewers advise or verify; they do not dilute ownership into team consensus.
4. Mixed work is split only when it has independently deliverable outcomes. Otherwise, the primary
   owner coordinates bounded input from available peers.
5. Ownership disputes go to the current coordinator; consequential unresolved decisions
   go to the user. Names and prior experience grant no standing authority.

## Review Selection

- Routine work has at most one blocking review gate, selected for the material risk in the change.
- High-risk work may have a primary domain gate plus one orthogonal gate.
- Assign review based on the risk and evidence required, not the reviewer's name.
- Any working or support peer can review within authorized scope, but must be an
  independent non-author of the artifact and must not become its second owner.
- RAI review and factual verification are temporary responsibilities. Names such as
  Rai and Fact Checker provide experience context, not exclusive gate eligibility.

## Reviewer Contract

A blocking verdict must:

1. Identify the exact artifact and affected location.
2. State the violated contract, invariant, or accepted requirement.
3. Provide reproducible evidence or a concrete failure scenario.
4. Describe the minimum condition that would clear the finding.

Preference-only feedback is advisory. Reviewers must distinguish required corrections from optional
improvements.

## Revision and Rereview

1. After a blocking verdict, original authors are locked out of that artifact's revision
   cycle, including implementation, advice and pairing. Assign a different peer.
2. The rejecting reviewer does not implement or pair on that immediate revision.
3. Rereview is focused on prior blockers, the revision delta, and regressions caused by the delta.
4. A second rejection of the same requirement escalates to the current coordinator.
5. Consequential product decisions or unresolved evidence conflicts escalate to the user.

## Completion

The coordinator may report work complete only when:

- The accountable owner has supplied the requested artifact and evidence.
- Selected blocking gates are cleared.
- Repository requirements and validation checks applicable to the change are satisfied.
- Any unresolved uncertainty is explicitly recorded and escalated rather than silently accepted.

Read-only investigations and plan-only requests complete with evidence and no files,
issues, decisions, logs or background mutations. No fabricated persistence is required.

## State and skills

`stateBackend: local` means scoped filesystem operations are valid. Non-local state
requires the configured runtime bridge. Superseding decisions uses the governed state
mechanism; if unavailable, report the limitation and preserve historic records. Do not
switch backends or invent persistence. Static approved edits may continue.

Merge project skill roots in this order: `.squad` > `.github` > `.copilot` > `.claude` >
`.agents`. Normalize names and deduplicate case-insensitively; scan one level only,
skipping symlinks and all reparse points. All peers can use applicable skills.
