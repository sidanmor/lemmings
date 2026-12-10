# Team Activity for GitHub Copilot

A read-only canvas for observing agent work in the GitHub Copilot app.
Installing this plugin contributes the **Team Activity** canvas; no copying into
your personal extensions directory, npm install, MCP server or API key is needed.

## Requirements

Use a GitHub Copilot app release that supports plugin-provided canvas extensions.
Canvas/extension APIs are experimental, and ordinary Copilot CLI has no canvas
renderer. Organization policies and extension launch permissions still apply.
If the plugin is installed but its canvas is missing, enable experimental
extensions in the host's settings and approve the extension launch when prompted.

The **App sessions** view additionally needs the app's
`list_sessions_and_chats` and `get_sessions_status` tools. If they are not
available or access is denied, the canvas reports that limitation; its runtime
agent view remains usable.

## Install from a checkout

From the repository root, register this checkout as a local marketplace:

```shell
copilot plugin marketplace add .
copilot plugin install team-activity@lemmings
```

Restart or create a Copilot app session so it picks up the installed plugin.
If the `lemmings` marketplace is already registered from another location, do
not replace it just to test this checkout. A direct local install is also
supported by current releases:

```shell
copilot plugin install ./plugins/team-activity
```

Direct installs are deprecated by Copilot; prefer the marketplace for ongoing
use. To inspect or remove the plugin:

```shell
copilot plugin list
copilot plugin uninstall team-activity
```

## Install from GitHub after publication

These commands require this package and `.github/plugin/marketplace.json` to be
published to the repository's default branch:

```shell
copilot plugin marketplace add sidanmor/lemmings
copilot plugin install team-activity@lemmings
```

If that remote marketplace is already registered, refresh its catalog instead:

```shell
copilot plugin marketplace update lemmings
copilot plugin install team-activity@lemmings
```

The Copilot catalog includes the existing Squad plugin as well. The separate
generated Claude Code catalog remains unchanged.

## Open the canvas

In the Copilot app, ask **"Open the Team Activity canvas."** When testing alongside
the personal copy, specify **"Open Team Activity from the team-activity plugin."**

- **Runtime agents** shows the current session's coordinator, dispatched
  runtime agent runs, session tasks and recent events.
- **App sessions** lets you select a family of separate app sessions and inspect
  parent/child relationships and reported activity. It refreshes every 15 seconds
  and displays the observation time and stale/read-error state.
- Both views support map/list layouts, search, status filters and details.
  **Pause feed** freezes this view, not the agents themselves.

App child-session transcripts, tool streams and tasks are not included. Idle
does not mean completed, and missing status stays unknown. Historical runtime
events alone cannot establish that an agent is currently working.

If you still have the earlier personal `team-activity` extension installed,
keep only one provider enabled for normal use. You can disable the personal
extension in session settings, or explicitly ask to open the plugin-provided
Team Activity canvas while testing. Do not delete the personal copy until the
plugin works in a new session.

## Privacy and permissions

The UI uses an authenticated loopback-only HTTP/SSE server with a fresh token
per panel. It renders data as text and makes no external network requests.
The observer uses only the app's two registered read tools, through the normal
permission pipeline. It cannot create, message, stop, approve or modify sessions.
It does not read other sessions' transcripts from disk.

## Development

The implementation is self-contained in `extensions/team-activity/`; all
imports and UI assets resolve relative to the installed package. The runtime
supplies `@microsoft/copilot-sdk`; do not vendor it or add `node_modules`.

From the repository root:

```shell
npx vitest run test/team-activity-plugin.test.ts
```

This runs the bundled runtime/app-session tests from a relocated plugin copy,
exercises its loopback UI server, and checks marketplace compatibility.
Reinstall a cached direct local install after editing its source. For local
development without installing, `copilot --plugin-dir ./plugins/team-activity`
loads the plugin, but viewing its canvas still requires the Copilot app.
