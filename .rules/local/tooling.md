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
