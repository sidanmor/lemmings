---
name: "agent-collaboration"
description: "Standard collaboration patterns for all squad agents — worktree awareness, decisions, cross-agent communication"
domain: "team-workflow"
confidence: "high"
source: "extracted from charter boilerplate — identical content in 18+ agent charters"
---

## Context

Every agent on the team follows identical collaboration patterns for worktree awareness, decision recording, and cross-agent communication. These were previously duplicated in every charter's Collaboration section (~300 bytes × 18 agents = ~5.4KB of redundant context). Now centralized here.

For marked shared mode, every prompt includes the full common contract from
`.squad/shared-instructions.md`, materialized from `SUPER_AGENT_CHARTER`.
Names and experience are metadata. Coordination, Scribe, Ralph, RAI review and
verification are temporary assignments; all peers can use applicable skills.

## Patterns

### Worktree Awareness
Use the `TEAM ROOT` path provided in your spawn prompt. All `.squad/` paths are relative to this root. If TEAM ROOT is not provided (rare), run `git rev-parse --show-toplevel` as fallback. Never assume CWD is the repo root.

### Decision Recording
Record accepted durable decisions only when authorized, using the configured governed
state mechanism. Local filesystem operations are valid for local state; non-local
backends require runtime tools. Missing governed tools must be reported, not bypassed.
An authorized inbox entry uses `.squad/decisions/inbox/{your-name}-{brief-slug}.md`.
Read-only investigations and plan-only requests can finish with evidence and no files,
issues, decisions, logs or background mutations.

Format:
```
### {date}: {decision title}
**By:** {Your Name}
**What:** {the decision}
**Why:** {rationale}
```

### Cross-Agent Communication
Exchange evidence directly using actual peer handles, or ask the coordinator to relay
when the host cannot message peers. Each concrete task has one accountable owner;
coordinate disjoint edit claims. Stay within temporary assignment authority, not
historical domain boundaries. Never recursively spawn outside the scheduler.

### Reviewer Protocol
An independent non-author verifies material results. After rejection, authors are
locked out of that artifact's revision cycle, including advice and pairing. The rejecting
reviewer must not implement the immediate revision. A different peer owns it and obtains
independent rereview; equal capabilities never authorize self-approval.

## Anti-Patterns
- Don't read all agent charters — you only need your own context + decisions.md
- Don't bypass the configured governed state mechanism; an authorized local inbox
  drop-box is valid, but missing required tools never justify a backend switch
- Don't modify histories without a scoped authorized assignment; preserve historical evidence
- Don't assume CWD is the repo root — always use TEAM ROOT
