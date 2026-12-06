# Work Routing

Dispatch ownership only. Team review gates and rejection mechanics live in
`.squad/governance.md`; repository-wide merge requirements remain in
`.github/PR_REQUIREMENTS.md`.

## Experience Map (not exclusive routing)

Every row records useful experience only. Any available working or support peer
can own any authorized task. The shared baseline is `.squad/shared-instructions.md`.

| Work Type | Route To | Examples |
|-----------|----------|----------|
| Cross-package architecture and unmatched work | architect | Compatibility strategy, Squad v2, adjudication |
| Agent orchestration | agent-orchestration-dev | Coordinator, casting, routing, prompts, spawns, handoffs |
| Public TypeScript contracts | typescript-api-contract-designer | Exports, schemas, declarations, API compatibility |
| SDK runtime | sdk-runtime-dev | Clients, sessions, events, streams, tools, cancellation, concurrency |
| Plugin platform | plugin-platform-dev | Plugins, marketplaces, manifests, sharing, upstreams, adapters |
| CLI behavior | cli-dev | Commands, parsing, init, upgrade, migrations, templates, bootstrap |
| Terminal experience | terminal-ux-dev | Ink, REPL, input, focus, rendering, accessibility |
| State and storage | state-storage-dev | Backends, memory, serialization, migrations, recovery, archival integrity |
| Local Git operations | git-specialist | Refs, worktrees, staging, merges, ignores, repository recovery |
| GitHub integration | github-integration-dev | APIs, CLI auth, issues, labels, PRs, remote coordination |
| Agentic workflows | agentic-workflows-dev | gh-aw sources, compilation, permissions, safe outputs, workflow contracts |
| Observability | observability-dev | OpenTelemetry, logs, metrics, traces, health, cost and usage |
| .NET agent framework | dotnet-agent-framework-dev | Squad.Agents.AI, multi-targeting, NuGet contracts |
| Unit and contract testing | unit-contract-tester | Vitest, deterministic integration, schemas, parsers, mutation quality |
| Integration and E2E testing | integration-e2e-tester | CLI journeys, Gherkin, Playwright, hosted workflow evidence |
| Security review | security-reviewer | Threat models, trust boundaries, secrets, injection, filesystem review |
| Release engineering | release-engineer | Builds, manifests, changesets, CI, npm/NuGet/binary publication |
| Documentation and DevRel | docs-devrel | README, guides, examples, migrations, API docs, website, release communication |

## Dispatch Rules

1. Each concrete task has exactly one accountable owner selected by objective,
   availability, evidence and explicit assignment authority, not permanent specialty.
2. A `squad:{id}` label addresses an assignment, not a capability boundary. Confirm
   the current owner and coordinate edit claims before taking over assigned work.
3. Split only independently deliverable outcomes. Contributors may exchange evidence
   and claim disjoint scopes without becoming additional owners of the same task.
4. Use stable roster IDs and support handles; do not rewrite casting history.
5. Coordination, Scribe, Ralph, RAI review and verification are temporary assignments.
   `@copilot` is a distinct external asynchronous mechanism requiring authorization.
6. Select an independent non-author reviewer. After rejection, authors cannot revise,
   advise or pair on that artifact; the rejecting reviewer cannot implement the
   immediate revision. Assign a different peer and obtain independent rereview.
7. Resolve ownership conflicts through the current coordinator; escalate consequential
   unresolved decisions to the user, not automatically to a permanent domain owner.
