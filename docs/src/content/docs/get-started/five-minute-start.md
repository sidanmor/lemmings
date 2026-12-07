# Quick start
Start a Lemmings team in a repository you own.

---
## Prerequisites
- **Git repository** — New or existing
- **GitHub Copilot CLI** — Installed and authenticated
- **Lemmings CLI** — [Link it from the fork checkout](installation.md)

---
## Install

After linking the CLI, switch to the project where the agents should work:

```bash
lemmings init
```
This creates `.squad/` for team state and `.github/agents/lemmings.agent.md` for the Copilot coordinator.

---
## Validate
Check that Lemmings created your team directory:
```bash
ls .squad/
```
You should see: `team.md`, `routing.md`, `decisions.md`, `agents/`, and more.
Check which team the CLI resolved:
```bash
lemmings status
```

---
## Try it
Run `lemmings` for the fork's interactive shell, or `copilot --agent lemmings` for the native Copilot coordinator. In VS Code, select **Lemmings** in Copilot Chat. Give the team one objective:
```
Create an Express server with a /health endpoint and verify that it returns HTTP 200.
```

---
## What just happened?
The default swarm divides work among peers rather than asking you to approve a cast. Review the changes and verification evidence before accepting the result.

---
## Next steps
[**Your first session**](first-session.md) — Step-by-step walkthrough of parallel work, decisions, and memory.
