# Installation

Lemmings does not require upstream Squad. Both the CLI executable and the public
Copilot agent are `lemmings`. Subcommands and `.squad/` team state are unchanged.
Where the upstream docs say `squad init`, for example, use `lemmings init`.

This rename does not change SDK APIs or package names, `/squad` workflow commands,
MCP identifiers such as `squad_state`, or other clients' selectors (including
Claude Code's `squad` agent and `squad:squad` plugin agent).

## Before you begin

All CLI installations need:

- **[Git](https://git-scm.com/)** and a new or existing Git repository
- **GitHub Copilot CLI**, installed separately and signed in, to run the agent team
- **[GitHub CLI](https://cli.github.com/)** only for GitHub issues, pull
  requests, project boards, and the work loop

Node.js 22.5 or later is required for npm installs. The install script,
Homebrew cask, WinGet package, and direct archives vendor Node.js, so they do
not need Node.js, npm, or access to `registry.npmjs.org`.

## Install the CLI

### Install a local npm tarball

Use this route if the public package is unavailable or you can't sign in to npm.
If you already have a Lemmings `.tgz`, install it using its path. To build your
own, run the following from the Lemmings checkout with Node.js 24 LTS:

```bash
npm ci
npm run pack:lemmings
npm i -g ./sidanmor-lemmings-2.0.0.tgz
```

Use the filename printed by the pack command if it differs. The archive includes
the matching SDK; building and installing still use your configured registry for
dependencies, but don't require an npm login or a separately installed Squad CLI.
After installing, you no longer need the checkout.

On Windows, if your default global prefix requires administrator access, use a
per-user prefix in PowerShell and make sure `$env:APPDATA\npm` is on `PATH`:

```powershell
npm i -g --prefix "$env:APPDATA\npm" .\sidanmor-lemmings-2.0.0.tgz
```

### From the Lemmings checkout

With Git and Node.js 24 LTS, clone the fork and link its CLI:

```bash
git clone https://github.com/sidanmor/lemmings.git
cd lemmings
npm ci
npm run dev:link
```

This links `lemmings` to the checkout; keep it in place.

### Install from public npm

Once `@sidanmor/lemmings` is published, install it globally:

```bash
npm i -g @sidanmor/lemmings
```

Installing a public package doesn't require an npm login. Until publication,
use the local tarball or a source checkout instead.

## Install without Node.js or npm on the target machine

The script, cask, WinGet package, and direct download require matching
[fork release assets](https://github.com/sidanmor/lemmings/releases).
Homebrew also needs a published cask, and WinGet needs a published manifest.
If the assets aren't available, build a bundle yourself or use a source option above.

### macOS or Linux install script

The verified install script selects the correct archive, checks its SHA-256,
and installs it under `/usr/local` or `$HOME/.local`:

```bash
curl -fsSL https://raw.githubusercontent.com/sidanmor/lemmings/dev/scripts/install.sh | sh
```

### Homebrew on macOS

```bash
brew tap sidanmor/lemmings
brew install --cask lemmings
```

Use `lemmings-preview` for release candidates or `lemmings-insider` for development
snapshots:

```bash
brew install --cask lemmings-preview
brew install --cask lemmings-insider
```

### WinGet on Windows

```powershell
winget install --id sidanmor.Lemmings --exact
```

Use the channel-specific package identifier for early builds:

```powershell
winget install --id sidanmor.Lemmings.Preview --exact
winget install --id sidanmor.Lemmings.Insider --exact
```

WinGet updates become searchable after the Windows Package Manager community
repository accepts the automated release pull request. If the package is not
found yet, use the direct Windows archive.

Only one fork channel can own the `lemmings` command at a time. Uninstall the current
Homebrew cask or WinGet package before switching channels.

### Direct download

Download the archive for your operating system and CPU from
[fork releases](https://github.com/sidanmor/lemmings/releases):

```text
lemmings-linux-x64.tar.gz     lemmings-darwin-x64.tar.gz    lemmings-win32-x64.zip
lemmings-linux-arm64.tar.gz   lemmings-darwin-arm64.tar.gz  lemmings-win32-arm64.zip
SHA256SUMS.txt
```

Verify the archive against `SHA256SUMS.txt`, unpack it, and add the directory
containing `lemmings` or `lemmings.exe` to `PATH`.

See [Standalone Install](../features/standalone-install.md) for version pinning,
custom install locations, checksums, bundle contents, CI examples, and current
signing limitations.

### Build a standalone bundle

If no matching release is available, assemble a bundle from the checkout:

```bash
npm ci
npm run build
node scripts/build-standalone.mjs
```

Add the resulting platform bundle directory under `dist-standalone/` to `PATH`
on the target machine. The build machine needs Node.js, npm, and access to
dependencies and Node.js release assets. See the [standalone build
instructions](../features/standalone-install.md) for platform flags and tooling.

## Run in Docker

For container deployments, build and run the fork's image from its checkout:

```bash
docker build -t lemmings:local .
docker run --rm lemmings:local lemmings --version
```

This doesn't install a host `lemmings` command. See the [container
reference](../reference/container-image.md) for runtime configuration.

## Choose an installation method

| Method | Platforms | Node.js required | Best for |
|--------|-----------|------------------|----------|
| npm | macOS, Linux, Windows | Yes | Global install of the published Lemmings package |
| Local tarball | macOS, Linux, Windows | Yes | Global install without npm login or publication |
| Source checkout | macOS, Linux, Windows | Yes | Install this fork without a published package |
| Install script | macOS, Linux | No | Verified command-line installation without npm |
| Homebrew | macOS | No | Stable, preview, and insider upgrades |
| WinGet | Windows | No | Stable, preview, and insider upgrades |
| Direct archive | macOS, Linux, Windows | No | Mirrors, offline staging, and controlled deployment |
| Build a standalone bundle | macOS, Linux, Windows | Build machine only | Create a portable bundle before a fork release |
| Docker | Docker hosts | No | Run Lemmings in a container rather than on the host |

## Verify the installation

```bash
lemmings --version
```

## Initialize Lemmings in your project

From your repository root:

```bash
lemmings init
copilot --agent lemmings
```

This creates:

```text
.github/agents/lemmings.agent.md  # public Copilot coordinator
.squad/                        # team state directory
```

You can also use `/agent lemmings` in an open Copilot CLI session or select
**Lemmings** in VS Code. Run `lemmings doctor` to check the project setup.
Add `--yolo` only if you want Copilot to run tools without approval prompts.

## Use Lemmings in VS Code

Open the initialized project in VS Code, open Copilot Chat, and select the
**Lemmings** agent. VS Code and the CLI share the same agents, decisions, and memory
from `.squad/`.

## Install the SDK

The fork CLI already uses the SDK in its workspace. If you are building a separate
application against the upstream Squad SDK, its public package and imports are unchanged:

```bash
npm install @bradygaster/squad-sdk
```

```typescript
import { defineConfig, loadConfig, resolveSquad } from '@bradygaster/squad-sdk';
```

See the [SDK Reference](../reference/sdk.md) for the typed configuration,
routing, and agent lifecycle APIs.

## Update Lemmings

Update the CLI through the same channel used to install it:

| Installed with | Update command |
|----------------|----------------|
| Public npm | `npm i -g @sidanmor/lemmings` after publication |
| Local tarball | Install a newer `.tgz` using the same npm prefix |
| Source checkout | Update your fork checkout, then rerun `npm ci` and `npm run dev:link` |
| Homebrew | `brew upgrade --cask lemmings` |
| Homebrew preview | `brew upgrade --cask lemmings-preview` |
| Homebrew insider | `brew upgrade --cask lemmings-insider` |
| WinGet | `winget upgrade --id sidanmor.Lemmings --exact` |
| WinGet preview | `winget upgrade --id sidanmor.Lemmings.Preview --exact` |
| WinGet insider | `winget upgrade --id sidanmor.Lemmings.Insider --exact` |
| Install script | Re-run the install script |
| Direct archive | Download and unpack the newer release |
| Locally built bundle | Build a new bundle from the updated checkout |
| Docker | Rebuild the image from the updated checkout |

Then refresh the Squad-owned files in each initialized project:

```bash
lemmings upgrade
lemmings doctor
```

`lemmings upgrade` preserves your agents, decisions, and history in `.squad/`.

If your own application depends on the public upstream SDK, update that dependency separately:

```bash
npm install @bradygaster/squad-sdk@latest
```

## Troubleshooting
### `lemmings: command not found`

Open a new terminal after installing. For npm, confirm the npm global binary
directory is on `PATH`. For the install script or direct archive, confirm the
selected install directory is on `PATH`.

### WinGet cannot find `sidanmor.Lemmings`

WinGet requires the fork's manifest to be published in `microsoft/winget-pkgs`.
Use the source checkout if the package or matching Windows archive is unavailable.

### `Cannot find .squad/ directory`

Run `lemmings init` from the repository root. Squad only resolves `.squad/` from the
current directory and its parents; it never falls back to a user-profile directory.

### Version mismatch between CLI and SDK

For a linked Lemmings CLI, rebuild from the same checkout with `npm ci` and
`npm run dev:link`. Installing a different SDK from npm does not update the
fork's workspace SDK.

## Next step

Continue to [Your First Session](first-session.md).
