# Automated Testing Policies

You must automatically create or update unit tests for every functional code change you make. Do not wait for explicit user instructions to write tests. Follow the specific frameworks, directory structures, and verification loops below:

## 1. Backend (Python / FastAPI)
- **Frameworks:** Use `pytest` and `pytest-asyncio` for all backend unit and integration tests.
- **Location:** Place tests inside the `tests/` directory mirroring the `app/` folder structure.
- **Mocking:** Always mock external network calls (such as `httpx` requests to the Open-Meteo API) and use SQLite test fixtures or memory databases to avoid altering production cache states.
- **Verification Loop:** Run your backend tests autonomously before completing a task by executing:
  ```bash
  pytest
  ```

## 2. Frontend (React / TypeScript)
- **Frameworks:** Use `Vitest` and `React Testing Library` for component and integration testing.
- **Location:** Place tests in the same directory as the component using the `.test.tsx` or `.spec.tsx` naming convention.
- **Leaflet & Maps Mocking:** If a component renders `Leaflet.js` maps, ensure the map container or tiles are mocked properly to prevent DOM measurement runtime errors during test execution.
- **Verification Loop:** Run your frontend tests autonomously before completing a task by executing:
  ```bash
  npm run test -- --run  # or 'yarn test' / 'vitest run' depending on package.json setup
  ```

## 3. Strict Task Completion Gate
- A task is not considered complete unless the relevant test files are created/modified, and the verification commands exit with a code `0` (success).


## 4. CI Checks and Branch Protection (SCRUM-108, SCRUM-119)
- **Before pushing,** run the same checks CI runs and make sure they pass:
  ```bash
  ruff check . && ruff format --check .          # Python lint, security and formatting
  pytest --cov                                   # backend tests, minimum coverage in .coveragerc
  cd frontend && npm run lint && npm run typecheck && npm run test:coverage
  ```
  Run `pip-audit -r requirements.txt`, `pip-audit -r requirements-dev.txt` and `npm audit --audit-level=high` when you change dependencies. Dev tooling is audited too (SCRUM-419): a high or critical advisory there fails CI instead of waiting for Dependabot.
- **Branch protection:** `develop` and `master` require the CI checks (Backend, Frontend, Docker image, and the two CodeQL analyses) to pass; the E2E job (SCRUM-352) runs alongside them but does not gate a merge yet. Merge a PR only after `gh pr checks <n>` shows every check passing, E2E included: because that job is non-blocking, a red E2E stops a merge by rule rather than by branch protection (SCRUM-425). Do not push directly to `develop` or `master`, and do not use an admin bypass, without asking the user first.
- **Fix findings, don't hide them:** Do not make a check pass by disabling it, lowering a coverage threshold, or adding a blanket suppression. A suppression needs a one-line reason in the code or config.
- **Coverage thresholds ratchet up (SCRUM-349):** both gates sit at the measured baseline rounded down, so they fail on a drop instead of tolerating one. As of 2026-11-29 that is `fail_under = 97` against 97.30% backend and statements 94 / branches 87 / functions 93 / lines 96 against 94.31 / 87.37 / 93.25 / 96.04 frontend. Raise a threshold with the release in which the baseline rises above it; lower one only with a linked ticket that states why, and record the new numbers in that release's notes.
- **Docker image:** The Trivy scan fails on fixable HIGH or CRITICAL vulnerabilities. Fix them in the Dockerfile or the pinned dependencies.

## 5. Pinned Python Dependencies (SCRUM-103)
- `requirements.txt` and `requirements-dev.txt` are generated and pinned with `==`. Never edit them by hand.
- To add or upgrade a package, edit `requirements.in` (runtime) or `requirements-dev.in` (tests and tools), then regenerate both files with `pip-compile` in a `python:3.14-alpine` container, as described in the README ("Updating Python dependencies"). Run the tests and commit all changed files together.

## 6. Shared Rules for All AI Tools (SCRUM-119, SCRUM-139, SCRUM-337)
- `.kiro/steering/*.md` is the single source of truth for the project rules, and Kiro reads it directly.
- `AGENTS.md` (Freebuff and Codebuff), `GEMINI.md` and `.config/antigravity/instructions.md` (Antigravity) are generated from these files. Do not edit them by hand: change a steering file, then run `python scripts/sync-ai-rules.py` and commit all of them. A pytest test fails when a generated file is out of date.
- Every generated file carries the complete rule body. There is no always-on/situational split and no byte budget on `AGENTS.md`: the tools in use do not truncate it, and Freebuff reads up to 64,000 characters. The only size check is Freebuff's own limit.
- Freebuff (SCRUM-139): Freebuff Desktop reads the root `AGENTS.md` and the skills in `.agents/skills/`. `.freebuff/rules.md` is generated from the same steering files plus a workflow inventory (the skills and the Kiro post-task hook), so changing a steering file, a skill in `.agents/skills/` or the hook in `.kiro/hooks/` requires running `python scripts/sync-ai-rules.py` and committing the regenerated files. Do not copy skills into `.freebuff/skills/`, because Freebuff already loads `.agents/skills/`. Freebuff has no project hooks, so the post-task container rebuild follows `release-versioning.md`.
- Reusable workflows live as skills in `.agents/skills/<name>/SKILL.md` (specs, CI checks, releases, container rebuild). Keep them consistent with the steering files and tool-neutral; they explain how, the steering files say what is required.

## 7. End-to-end smoke suite (Playwright, SCRUM-352)

- **What it covers:** the paths jsdom cannot reach — real Leaflet initialisation, tile layers, the canvas capture behind PNG export and the base-map export restrictions. `frontend/e2e/` holds the specs: barbs and the colour legend render, stepping the forecast hour redraws, a PNG downloads under the model+hour name, the OpenStreetMap bases refuse range exports, Google Satellite refuses export entirely, and the quota 503 shows a dismissible warning.
- **How it runs:** `cd frontend && npm run e2e` builds the app and runs Playwright against it served by uvicorn (`frontend/e2e/serve_app.py`), with Open-Meteo stubbed inside that process and a throwaway SQLite database. Nothing reaches the network.
- **Chromium only:** one engine reaches every code path the suite exists to protect, and a second browser doubles the CI minutes without adding coverage of the map; WebKit's Linux build is also not what macOS Safari runs, so it would not be the browser it claims to be. Revisit when a bug is engine-specific.
- **CI:** the `E2E (Playwright, chromium)` job runs on every pull request to `develop` and `master` with a 20-minute timeout, uploads the Playwright report, trace and screenshots when it fails, and is **non-blocking** (`continue-on-error`) until it has a stable green history; make it required in branch protection after that, and remove the flag then. It also writes its outcome, ticket and failing specs into the job summary (SCRUM-425), so a failure is visible even though the run stays green.
- **When it fails in CI:** download the `playwright-artifacts` artefact and open the trace with `npx playwright show-trace`; the trace has the DOM snapshot, network log and screenshots at each step.
