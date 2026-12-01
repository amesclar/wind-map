# Rules plumbing in this repository (wind-map)

- **The `.rules/` layers are the source of truth.** `.rules/core/*.md` is vendored byte-identical from
  the upstream `ai-rules` repository at the tag `rules.json` names, `.rules/stack.md` is the
  `python-react` profile, `.rules/group/*.md` holds the development group's own rules and
  `.rules/local/*.md` the rules only this repository needs. Do not edit `.rules/core` or
  `.rules/stack.md`: `python scripts/rules.py check` fails when they differ from the pinned tag.
- **The upstream is published (SCRUM-422).** https://github.com/amesclar/ai-rules is the one source of
  the core and the profiles, and its `v*` tags are protected. `ai-rules/` in this tree is the snapshot
  of what `v0.1.0` shipped; change a rule there, not here, and pin the new tag with `sync`.
- **One generator, every target.** `python scripts/rules.py render` writes `AGENTS.md`, `GEMINI.md`,
  `.config/antigravity/instructions.md`, `.kiro/steering/00-project-rules.md` and `.freebuff/rules.md`
  from `rules.json`. A pytest test fails when one is stale, so a rule change never lands without them.
- **Pinning a new upstream tag:** `python scripts/rules.py sync vX.Y.Z` vendors it and rewrites every
  target; review the diff as a rule change, because that is what it is.
- **Check before pushing:** `python scripts/rules.py check` — it also fails on a hand-edited vendored
  file, an override upstream did not open, a parameter below its floor and a stack with no profile.
- **Kiro reads only `.kiro/steering/`,** so that directory holds one generated file and nothing else.
- **Freebuff** reads up to 64,000 characters of `.freebuff/rules.md`, which carries the same body plus the
  workflow inventory: the skills in `.agents/skills/` and the Kiro post-task hook. The limit is checked on
  every render. Do not copy skills into `.freebuff/skills/`; Freebuff already loads `.agents/skills/`.
- **A workflow is a skill.** `.agents/skills/<name>/SKILL.md` explains how to do something and stays
  tool-neutral; these rules say what must be done.
- **Overrides are data, not edits.** A rule the upstream marks `overridable` can be replaced in
  `rules.json` with `rule`, `text`, `by`, `approved` (the link that approved it) and `base_sha` (the hash
  of the core file when it was approved); the rendered file then carries
  `<!-- overridden: <rule> by <by> (<approved>) -->`. Strengthen what the core says; never weaken it.
