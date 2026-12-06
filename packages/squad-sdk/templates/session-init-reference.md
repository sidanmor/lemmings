# Session Init Reference

Choose roster mode before setup. Marked shared mode uses the full identical
`.squad/shared-instructions.md` baseline materialized from `SUPER_AGENT_CHARTER`
for working/support peers, including lightweight prompts. Fresh `lemmings init`
defaults to shared peers; explicit legacy setup uses `--roles`. Ordinary upgrade
and re-init preserve existing teams and history; migration requires explicit authorization.

Greet the user with the locally stamped Squad version. The fork's CLI
(`@sidanmor/lemmings-cli`) is private. Do not query npm dist-tags, read upstream's
update cache, download a replacement, or announce that a release is available.

## When the user requests an upgrade

1. Distinguish updating the installed **fork** from refreshing **project files**.
   For a checkout install, the user updates that checkout, then runs
   `npm ci && npm run dev:link` **there**, not in their team project. For a
   packaged install, use matching fork CLI and SDK artifacts together.
2. In the team project, preview managed-file changes with `lemmings upgrade --dry-run`.
   If `lemmings` is not on PATH and the repository launcher exists, use
   `node .squad/squad.mjs upgrade --dry-run`. Do not substitute upstream `squad`.
3. Show the planned changes and obtain approval before applying `lemmings upgrade`
   (or the same repository launcher without `--dry-run`). If the launcher is
   missing or a command is denied, stop and report it.
4. Report the actual result. Restart the host session to load refreshed agent
   instructions. Team state remains under `.squad/`, and the agent is still `squad`.
