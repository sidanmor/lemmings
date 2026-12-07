# Skills System

**Try this to see what your team learned:**
```
Show me what skills this team has learned
```

**Try this to list all accumulated knowledge:**
```
List all skills
```

**Try this to document a reusable pattern:**
```
Create a skill for our deployment process
```

Agents learn from real work and write skill files — reusable patterns, conventions, and techniques. Skills compound over time, making your team smarter with each project.

---

## Where Skills Live

```
.squad/skills/{skill-name}/SKILL.md
.github/skills/{skill-name}/SKILL.md
```

Each skill is a directory containing a `SKILL.md` file. Skills are **team-wide knowledge** — not tied to individual agents. All agents can read and use any skill.

Project discovery merges five roots in order: **`.squad` > `.github` > `.copilot` >
`.claude` > `.agents`**. Normalize names (NFC and whitespace/zero-width trimming),
deduplicate case-insensitively, and keep the highest-precedence definition. Scan one
level only and skip symlinks and all reparse points. `.squad/skills` holds team-earned
knowledge; `.github/skills` is the installed project playbook. `.copilot/skills` is
the retained legacy location, not the destination for new bundled skills.

Shared peers all receive the identical `.squad/shared-instructions.md` baseline,
materialized from `SUPER_AGENT_CHARTER`, even in lightweight prompts. Expertise
does not exclude other skills; scoped permissions and independent review still apply.
Read-only skill inventories and plans require no writes, issues, decisions or background activity.

> **Portable across projects**: Skills export and import with your team. When you move a trained team to a new repo, all their earned knowledge comes with them.

---

## Types of Skills

### Built-in Skills

Squad installs a curated set of built-in skills during `lemmings init` and refreshes
managed definitions during `lemmings upgrade`. Common examples include:

1. **squad-conventions** — Core squad patterns and file layout
2. **error-recovery** — Graceful failure handling and retry patterns
3. **secret-handling** — Credential safety and secrets management
4. **git-workflow** — Branch naming, commit conventions, PR flow
5. **session-recovery** — Checkpoint and recovery after restarts
6. **reviewer-protocol** — Code review gates and approval flow
7. **test-discipline** — Test-first discipline and coverage expectations
8. **agent-collaboration** — Multi-agent handoff and parallel work patterns

Built-in skills are prefixed with their domain (e.g., `github-`, `secrets-`, `session-`). They're overwritten on upgrade to ensure you always have the latest patterns.

### Starter skills

Legacy term for built-in skills. Previously called "starter skills" and prefixed with `squad-` (e.g., `squad-conventions`). Now standardized as domain-prefixed built-in skills.

### Session Recovery

The `session-recovery` skill teaches agents to find and resume interrupted Copilot CLI sessions. When a session is interrupted (terminal crash, network drop, machine restart), in-progress work may be left incomplete. This skill uses `session_store` SQL queries to detect abandoned sessions, inspect checkpoint progress, and resume work. See [`.squad-templates/skills/session-recovery/SKILL.md`](https://github.com/github/squad/blob/dev/.squad-templates/skills/session-recovery/SKILL.md) for query patterns and examples.

### Earned skills

Written by agents from real work on your project. When an agent discovers a reusable pattern — a deployment strategy, a testing technique, an API integration approach — it writes a skill file.

---

## Confidence Lifecycle

Earned skills have a confidence level that reflects how battle-tested they are:

| Level | Meaning |
|-------|---------|
| **Low** | First written — based on a single experience |
| **Medium** | Applied successfully in multiple contexts |
| **High** | Well-established, consistently reliable |

Confidence only goes up, never down. A skill that reaches `high` stays there.

---

## How Skills Are Used

1. **Before working**, agents read skill files relevant to the task at hand
2. **Skill-aware assignment** — the coordinator supplies applicable skills to any
   available peer; learned experience informs assignment without becoming exclusive ownership.
3. **After working**, agents may write new skills or update existing ones based on what they learned

---

## Example

After successfully setting up a CI pipeline, an agent might create:

```
.squad/skills/ci-github-actions/SKILL.md
```

```markdown
# CI with GitHub Actions

**Confidence:** medium

## Pattern
- Use `actions/checkout@v4` for repo access
- Cache node_modules with `actions/cache@v4` using hash of package-lock.json
- Run lint, test, and build as separate jobs for parallel execution
- Use `concurrency` groups to cancel superseded runs

## Learned from
- Initial CI setup (session 3)
- Pipeline optimization after slow builds (session 7)
```

---

## Tips

- Skills compound over time. A mature project has skills covering testing patterns, deployment procedures, API conventions, and more.
- Built-in skills are overwritten on upgrade. Earned skills are never touched.
- **Skills are shared across the whole team** — any peer can use an applicable skill,
  discovered from the merged project roots rather than private per-agent copies.
- You can manually edit skill files if you want to seed knowledge (e.g., paste your team's existing conventions into a `SKILL.md`).
- **Skills survive export/import** — your team's accumulated knowledge is fully portable across projects.

## Sample Prompts

```
list all skills
```

Shows the winning skill definitions from all five project roots with confidence levels.

```
what's the confidence level for the CI skill?
```

Checks how battle-tested a specific earned skill is.

```
create a skill for our deployment process
```

Manually creates a new skill file and guides you through documenting the pattern.

```
which skills have low confidence?
```

Finds recently-created skills that haven't been validated across multiple contexts yet.

```
bump the testing skill to high confidence
```

Manually increases the confidence level after successful repeated use.
