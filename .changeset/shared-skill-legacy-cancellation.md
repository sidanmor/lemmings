---
"@sidanmor/lemmings-cli": patch
"@bradygaster/squad-sdk": patch
---

Merge manifest-free skill imports across the five project roots with
case-insensitive precedence and preserve legacy `.ai-team` skill listing and
publishing. Keep approved swarm operations cancellable through the shell's
normal Ctrl+C dispatch path.
Cancel the active objective even while a peer approval is pending, waiting for
teardown before returning to the prompt. Remove obsolete generated Claude custom
skills with underscore or Unicode IDs while preserving user-owned skills and
non-reparse discovery.
Display complete, control-escaped permission targets for every action kind;
deny requests whose targets are missing or cannot be displayed without exposing credentials.
