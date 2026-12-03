# Lemmings

[English](README.md) | [中文](README.zh.md)

**Give your AI team one objective.** Lemmings is a fork of [Squad](https://github.com/github/squad). Its **Super Agents** divide the work and check one another's conclusions before returning an answer. You review the evidence and decide what to ship.

## What you need

- **[Git](https://git-scm.com/), Node.js, and npm** to build and link the CLI on Windows, macOS, or Linux. Node.js 24 LTS with its bundled npm is recommended. The CLI declares a minimum of Node.js 22.5, but the checkout's locked development tools require a newer version.
- **[GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli)** for the interactive `lemmings` shell. Install it separately, start `copilot`, and sign in with an account that has Copilot access.
- **Optional:** [GitHub CLI](https://cli.github.com/) (`gh`) for GitHub operations such as issues and pull requests. Use `gh auth login` for those operations; it is not required to link Lemmings.

## 1. Install from the Lemmings checkout

In your first terminal, open the root of the [Lemmings fork](https://github.com/sidanmor/lemmings) checkout. The repository name alone doesn't tell you which CLI a revision builds. **Check the workspace before linking:**

```bash
npm pkg get name --workspace packages/squad-cli
```

The output must include `@sidanmor/lemmings-cli`. If it shows `@bradygaster/squad-cli`, stop and switch to the checkout containing Lemmings. From the correct checkout, run:

```bash
npm ci
npm run dev:link
lemmings --version
```

`dev:link` builds the CLI with its matching SDK and links the **`lemmings`** command to this checkout. Keep the checkout in place. No published Lemmings package is required, and you can keep upstream `squad` installed.

## 2. Run your first objective in your project

Open a **second terminal in the Git repository you want the agents to work on**, not in the Lemmings checkout. For a new project, create its directory and run `git init` there first. Then run:

```bash
lemmings init "Identify how this project is tested. Verify one test command and report the result."
lemmings
```

`init` creates `.squad/team.md` in your project. The interactive shell picks up the saved objective once; you don't need to repeat it or approve a cast. Two peers start the work, and a different peer checks the proposed answer. To check the project setup afterward, run `lemmings doctor` from the same directory.

## Other ways to work with your team

- **Native Copilot:** In the initialized project, run `copilot --agent squad` or select **Squad** in VS Code's Copilot Chat. The fork's CLI is `lemmings`; the agent name `squad` and the shared state directory `.squad/` are unchanged.
- **Other clients:** Copilot is the default. Choose a client with `lemmings init --client <name>`: `copilot`, `claude` (Claude Code), `kiro`, `opencode`, `cursor`, `codex` (OpenAI Codex), or `antigravity` (Google Antigravity). Use a comma-separated list such as `copilot,cursor,codex`, or `all`. See the [per-client launch and MCP setup guide](docs/src/content/docs/scenarios/using-squad-across-clients.md) for sign-in and model access.
- **Role-based teams:** Existing specialist teams keep their roster. Use `lemmings init --roles` only if you want to create a new team with fixed roles rather than the default swarm.

## Next steps

- [First session guide](docs/src/content/docs/get-started/first-session.md) — working with your team.
- [GitHub Agentic Workflows](docs/src/content/docs/guide/gh-aw.md) — setup and usage.
- [Lemmings documentation](docs/src/content/docs) — upgrades, features, and reference guides. To browse the site locally, see the [docs preview instructions](docs/README.md).
- [Contributing](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)
