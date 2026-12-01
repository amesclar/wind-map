---
name: ci-checks
description: Run the same checks as GitHub CI (ruff, pytest with coverage, eslint, tsc, vitest with coverage, audits, AI rule sync) before committing or pushing wind-map changes. Use before every push and before saying a task is done.
---

# CI checks

Run from the repository root. Every command must exit 0. Fix findings; never lower coverage thresholds, disable checks or add blanket suppressions.

## Backend
```bash
ruff check .
ruff format --check .   # line-length 120 in ruff.toml
pytest --cov            # threshold in .coveragerc
```
Python 3.14. If needed, install tools with `pip install -r requirements-dev.txt`.

## Frontend
```bash
cd frontend
npm ci                  # only if node_modules is missing or package-lock.json changed
npm run lint
npm run typecheck
npm run test:coverage   # thresholds in vitest.config.ts
```

## Conditional
- Rules changed (`.rules/local/*.md`, `.rules/group/*.md`, `rules.json`, `.agents/skills/*/SKILL.md`, `.kiro/hooks/*.json`): `python scripts/rules.py render` (regenerates `AGENTS.md`, `GEMINI.md`, `.config/antigravity/instructions.md`, `.kiro/steering/00-project-rules.md` and `.freebuff/rules.md`); commit all generated files. `python scripts/rules.py check` must print `OK` — it also fails on a hand-edited vendored file, an override upstream did not open, a parameter below its floor and a stack with no profile.
- Python dependencies changed: `pip-audit -r requirements.txt` and `pip-audit -r requirements-dev.txt` (edit `requirements*.in` and regenerate with `pip-compile`; never edit the `.txt` files by hand).
- npm dependencies changed: `npm audit --audit-level=high`, over the whole tree: a high or critical advisory in dev tooling fails CI too (SCRUM-419).
- Dockerfile or runtime changed: `docker build -t wind-map .` and check `curl -fsS http://localhost:5005/api/health` (see the `rebuild-container` skill).

## After pushing
Open the PR into `develop` with title `[SCRUM-xxx] ...`. Once `gh pr checks <n>` shows Backend, Frontend, Docker image, both CodeQL checks and E2E passing, transition the ticket to Done (SCRUM-141), then merge.

The E2E job is non-blocking (`continue-on-error`, SCRUM-352), so a red E2E stops a merge by rule rather than by branch protection (SCRUM-425): open the check's **Summary** tab before merging, where the job writes its outcome, the failing specs and the `playwright-artifacts` upload. Never merge over a red E2E, and do not re-run it hoping for green without saying that you did.
