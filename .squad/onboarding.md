# Shared Peer Onboarding

All peers are available under `.squad/shared-instructions.md`; no deferred onboarding
blocks assignments. An onboarding exercise is an optional bounded learning assignment,
not a domain qualification or permanent capability boundary.

## Activation Boundary

- Assign peers individually or in an explicitly bounded batch.
- Onboarding is read-only unless the user separately authorizes product changes.
- Use current source, tests, workflows, documentation, issues, and repository configuration as
  evidence. Do not reconstruct the retired team from Git history.
- Keep each peer within the user's objective, permissions and temporary edit authority.

## Required Onboarding Record

Each assigned peer completes its agreed exercise and returns one response containing all nine
sections:

1. **Scope map** — relevant packages, directories, workflows, and public surfaces.
2. **Evidence inspected** — concrete files, tests, commands, issues, and documentation consulted.
3. **Representative trace** — one end-to-end path through the owned domain.
4. **Contracts and invariants** — behavior that must remain stable, including compatibility edges.
5. **Risk boundaries** — failure modes, security or data boundaries, and temporary edit claims.
6. **Validation map** — the smallest commands and evidence that verify changes in this domain.
7. **Collaboration map** — upstream inputs, downstream consumers, reviewers, and handoff points.
8. **Current gaps** — evidence-backed gaps or unknowns, separated from recommendations.
9. **Completion statement** — exercise result, unresolved questions, and proposed durable updates.

## Evidence and Persistence Rules

- Cite repository-relative paths and exact commands; do not claim knowledge without evidence.
- Do not create product changes, issues, PRs, or durable decisions as a side effect of onboarding.
- Proposed team learnings use the configured governed state mechanism only after
  explicit acceptance. An authorized local inbox may use `.squad/decisions/inbox/`;
  missing required tools are reported without inventing persistence or rewriting history.
- Reusable procedures may be proposed for `.squad/skills/`; do not copy them into every charter.
- Decision curation is temporary. Do not create onboarding logs or histories merely to
  mark an exercise complete; preserve existing experience and historical records.

## Completion Gate

Onboarding is complete only when all nine sections are present, the agreed exercise is answered,
the temporary assignment agrees with `.squad/routing.md`, and an independent non-author has checked
the record for unsupported claims or unintended product mutations.
