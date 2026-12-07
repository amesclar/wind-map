<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/local/tooling.md and .rules/prose/tooling.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Rules plumbing in this repository (wind-map)

- **Change the layer that owns the rule, and nothing else.** `.rules/core/*.md` is vendored byte-identical
  at the tag `rules.json` names and `.rules/stack.md` is the `python-react` profile: neither is edited
  here, and `python scripts/rules.py check` fails when either differs from the pin. This repository's own
  rules live in `.rules/local/`, and what a rule needs beyond the rule itself goes in `.rules/prose/`.
- **One generator, every target.** `python scripts/rules.py render` writes `AGENTS.md`, `GEMINI.md`,
  `.config/antigravity/instructions.md`, `.kiro/steering/00-project-rules.md` and `.freebuff/rules.md`
  from `rules.json`, and rebuilds the pages under `docs/rules/`. A pytest test fails when a target is
  stale. Do not edit a generated file: change the layer and render.
- **Pinning a new upstream tag** is `python scripts/rules.py sync vX.Y.Z`, reviewed as the rule change it
  is; `check` is the gate before a push.
- **A workflow is a skill.** `.agents/skills/<name>/SKILL.md` explains how to do something and stays
  tool-neutral; these rules say what must be done.

## How it works

The upstream is published (SCRUM-422): https://github.com/amesclar/ai-rules is the one source of the core
and the profiles, and its `v*` tags are protected. There is no copy of it in this tree (SCRUM-426): change
a rule upstream, then pin the new tag with `sync`.

The layers are split by who owns each one. `.rules/core/*.md` is vendored byte-identical from the tag,
`.rules/stack.md` is the `python-react` profile, `.rules/group/*.md` holds the development group's own
rules and `.rules/local/*.md` the ones only this repository needs. `.rules/prose/<stem>.md` carries the
long-form half of a rule file - what it is for and why - so an agent reads the rules and a person reads
the reasoning on the page under `docs/rules/`.

`check` fails on a hand-edited vendored file, an override the upstream did not open, a parameter below
its floor, a stack with no profile, a layer past its budget and a stale human page. Budgets are per layer
and set in `rules.json`, so the body cannot creep back to the size that made it unreadable.

Kiro reads only `.kiro/steering/`, so that directory holds one generated file and nothing else. Freebuff
reads up to 64,000 characters of `.freebuff/rules.md`, which carries the same body plus the workflow
inventory: the skills in `.agents/skills/` and the Kiro post-task hook. The limit is checked on every
render. Do not copy skills into `.freebuff/skills/`; Freebuff already loads `.agents/skills/`.

Overrides are data, not edits. A rule the upstream marks `overridable` can be replaced in `rules.json`
with `rule`, `text`, `by`, `approved` (the link that approved it) and `base_sha` (the hash of the core
file when it was approved); the rendered file then carries
`<!-- overridden: <rule> by <by> (<approved>) -->`. Strengthen what the core says; never weaken it.
