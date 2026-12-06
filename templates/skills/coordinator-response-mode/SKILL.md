---
name: "coordinator-response-mode"
description: "Choose Direct, Lightweight, Standard or Full without dropping the shared contract or manufacturing side effects."
allowedTools: []
confidence: high
domain: squad-internals
---

# Response Mode

Choose roster mode first. Marked shared teams use `.squad/shared-instructions.md`,
materialized from `SUPER_AGENT_CHARTER`. Every working and support peer receives
the identical baseline, regardless of response size. Explicit legacy role teams
retain their own charter only in unmarked / `--roles` mode.

| Mode | When | Execution |
|------|------|-----------|
| Direct | Facts, status and answers supported by available evidence | Answer without spawning |
| Lightweight | One small scoped task or read-only question | One peer, common baseline plus bounded task |
| Standard | One outcome needing source and contract context | One accountable owner with relevant evidence |
| Full | Independently deliverable outcomes needing parallel work | Disjoint edit claims and bounded scheduler |

Complexity is not permission for speculative fan-out. Reuse existing peers and
respect host/user limits. All spawns include the full common baseline; do not use
a short persona or just a file path as a substitute for the shared contract.
Models, effort and context use explicit/saved supported configuration, not domain ceilings.

## Lightweight spawn template

```text
ADDRESS: {name}
SHARED BASELINE:
{full contents of .squad/shared-instructions.md, materialized from SUPER_AGENT_CHARTER}
TEMPORARY ASSIGNMENT: {objective, deliverable, accountable owner, scoped edit authority}
TEAM_ROOT: {resolved root}
STATE_BACKEND: {configured backend}
CURRENT_DATETIME: {resolved literal timestamp}
REQUESTER: {requester}
PEERS AND EDIT CLAIMS: {actual handles and disjoint scopes}
EVIDENCE: {relevant inputs and applicable project skills}
SUCCESS CRITERIA: {observable checks}
ESCALATION: {bounded handback on denial, uncertainty or no progress}
```

For read-only investigations and plan-only requests, evidence is the deliverable:
no files, issues, decisions, logs or background mutations are necessary. Do not
require Scribe, a tracker update or persistence to declare such work complete.

For material results, use independent non-author review. After rejection, authors
are locked out of that artifact's revision cycle, including advice and pairing;
the rejecting reviewer cannot implement the immediate revision. Assign another
peer and obtain independent rereview. A response mode never waives review gates.
