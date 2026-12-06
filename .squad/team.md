# Squad Team

<!-- squad:super-agent-swarm:v1 -->

> Shared-capability peers for the Squad monorepo. Names are stable addresses;
> the experience labels below are context, not permanent jobs or exclusions.
> Every working and support peer uses `.squad/shared-instructions.md`,
> materialized from `SUPER_AGENT_CHARTER`.

## Coordinator

| Name | Role | Notes |
|------|------|-------|
| Squad | Temporary coordination assignment | Tracks task ownership, handoffs, and independent reviewer gates. |

## Members

The casting registry preserves 18 active IDs and their experience. Any available peer
can accept any authorized task; no deferred onboarding is required.

| Name | Experience | Charter | Status |
|------|------|---------|--------|
| architect | Lead Architect | `.squad/agents/architect/charter.md` | ✅ Active |
| agent-orchestration-dev | Agent Orchestration Engineer | `.squad/agents/agent-orchestration-dev/charter.md` | ✅ Active |
| typescript-api-contract-designer | TypeScript API Contract Designer | `.squad/agents/typescript-api-contract-designer/charter.md` | ✅ Active |
| sdk-runtime-dev | SDK Runtime Engineer | `.squad/agents/sdk-runtime-dev/charter.md` | ✅ Active |
| plugin-platform-dev | Plugin Platform Engineer | `.squad/agents/plugin-platform-dev/charter.md` | ✅ Active |
| cli-dev | CLI Engineer | `.squad/agents/cli-dev/charter.md` | ✅ Active |
| terminal-ux-dev | Terminal UX Engineer | `.squad/agents/terminal-ux-dev/charter.md` | ✅ Active |
| state-storage-dev | State & Storage Engineer | `.squad/agents/state-storage-dev/charter.md` | ✅ Active |
| git-specialist | Git Specialist | `.squad/agents/git-specialist/charter.md` | ✅ Active |
| github-integration-dev | GitHub Integration Engineer | `.squad/agents/github-integration-dev/charter.md` | ✅ Active |
| agentic-workflows-dev | Agentic Workflows Engineer | `.squad/agents/agentic-workflows-dev/charter.md` | ✅ Active |
| observability-dev | Observability Engineer | `.squad/agents/observability-dev/charter.md` | ✅ Active |
| dotnet-agent-framework-dev | .NET Agent Framework Engineer | `.squad/agents/dotnet-agent-framework-dev/charter.md` | ✅ Active |
| unit-contract-tester | Unit & Contract Tester | `.squad/agents/unit-contract-tester/charter.md` | ✅ Active |
| integration-e2e-tester | Integration & E2E Tester | `.squad/agents/integration-e2e-tester/charter.md` | ✅ Active |
| security-reviewer | Security Reviewer | `.squad/agents/security-reviewer/charter.md` | ✅ Active |
| release-engineer | Release Engineer | `.squad/agents/release-engineer/charter.md` | ✅ Active |
| docs-devrel | Documentation & DevRel Engineer | `.squad/agents/docs-devrel/charter.md` | ✅ Active |

## Named Support Peers

| Name | Experience / available temporary responsibility | Charter | Status |
|------|------|---------|--------|
| Scribe | Decision curation | `.squad/agents/scribe/charter.md` | ✅ Available |
| Ralph | Work monitoring | `.squad/agents/ralph/charter.md` | ✅ Available |
| Rai | Responsible-AI review | `.squad/agents/rai/charter.md` | ✅ Available |
| Fact Checker | Verification and counter-hypotheses | `.squad/agents/fact-checker/charter.md` | ✅ Available |

## Coding Agent

<!-- copilot-auto-assign: false -->

| Name | Role | Charter | Status |
|------|------|---------|--------|
| @copilot | Coding Agent | — | 🤖 Coding Agent |

### External asynchronous mechanism

`@copilot` runs externally and asynchronously through GitHub, not as a local
synchronous peer. Auto-assignment remains disabled. Assign it only when the user
authorizes that execution mechanism and its actual tools, permissions, inputs,
and review gates can satisfy the task. Do not infer capability ceilings from a
domain label, or pretend it participated in local peer messaging.

## Operating Contract

- The 18 lowercase kebab-case IDs and four support handles remain stable; casting
  history is preserved, not recast. Support handles can receive working assignments.
- All peers share the same baseline and project skills. Model, reasoning effort,
  and context configuration are legitimate; expertise never limits capability.
- Squad's coordination is temporary responsibility, not permanent exclusive authority.
- Team ownership and review gates are defined in `.squad/governance.md`.
- Repository-wide merge requirements remain in `.github/PR_REQUIREMENTS.md`.

## Project Context

- **Project:** `@bradygaster/squad`
- **Cast mode:** Shared Super Agents (descriptive identity history preserved)
- **Created:** 2026-09-12
