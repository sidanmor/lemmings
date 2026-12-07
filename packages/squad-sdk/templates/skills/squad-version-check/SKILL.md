---
name: "squad-version-check"
description: "Check the installed fork and the version stamped in project instructions without contacting a registry."
allowedTools: []
confidence: high
domain: squad-internals
---

# Squad CLI version and project upgrades

The fork's npm workspace is `@sidanmor/lemmings-cli` and its only executable is
`lemmings`. The CLI uses the matching fork build of `@bradygaster/squad-sdk`.
Neither an upstream CLI version nor an upstream npm dist-tag identifies this
checkout. Never use `npx` to discover or replace it.

- **Installed CLI:** Run `lemmings --version`. If it is not on PATH, use
  `node .squad/squad.mjs --version` when the repository launcher is present.
- **Project version:** Read the `<!-- version: … -->` stamp in
  `.github/agents/lemmings.agent.md` (read `squad.agent.md` only for an
  installation not yet migrated). It is written by init/upgrade, not a
  statement that the build was published.
- **Project refresh:** Preview with `lemmings upgrade --dry-run`. After approval,
  run `lemmings upgrade` to refresh managed files; it preserves the team roster,
  routing, decisions, and agent histories. Do not edit the stamp to simulate
  an upgrade.
- **CLI update:** Update the fork checkout, then run `npm ci && npm run dev:link`
  from that checkout, or reinstall matching fork artifacts together.
  Do not install either package alone from the public registry.

If a launcher is missing or denied, report that rather than switching to
upstream. See `.squad/templates/session-init-reference.md` for the update flow.
