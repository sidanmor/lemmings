# Ceremonies

> Team meetings that happen before or after work. Each squad configures their own.

Marked shared mode uses `.squad/shared-instructions.md` materialized from
`SUPER_AGENT_CHARTER`. Facilitation and verification are temporary assignments to
available peers; `lead` is legacy `--roles` / unmarked-team affinity only.
Preserve this local manual-retrospective customization. Ceremonies never require
files, logs, issues or decisions for read-only/plan-only completion.

## Design Review

| Field | Value |
|-------|-------|
| **Trigger** | auto |
| **When** | before |
| **Condition** | multi-agent task involving 2+ agents modifying shared systems |
| **Facilitator** | lead |
| **Participants** | all-relevant |
| **Time budget** | focused |
| **Enabled** | ✅ yes |

**Agenda:**
1. Review the task and requirements
2. Agree on interfaces and contracts between components
3. Identify risks and edge cases
4. Assign action items

---

## Retrospective

| Field | Value |
|-------|-------|
| **Trigger** | manual |
| **When** | after |
| **Condition** | user requests reflection on completed work |
| **Facilitator** | lead |
| **Participants** | all-involved |
| **Time budget** | focused |
| **Enabled** | ✅ yes |

Retrospectives are advisory and run only when requested. They do not create
history, audit-trail, or session-log artifacts.

**Agenda:**
1. What happened? (facts only)
2. Root cause analysis
3. What should change?
4. Action items for next iteration
