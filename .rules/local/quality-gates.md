# Quality gates here (this repository)

The core rules set the policy; the `python-react` profile sets the commands. These are this repository's
current numbers and jobs.

- **Coverage baselines (SCRUM-349):** as of 2026-11-29 the backend measures 97.30% against a `fail_under`
  of 97 in `.coveragerc`, and the frontend 94.31 / 87.37 / 93.25 / 96.04 across statements / branches /
  functions / lines against 94 / 87 / 93 / 96 in `vitest.config.ts`. Both gates sit at the baseline
  rounded down, so they fail on a drop instead of tolerating one.
- **The end-to-end suite (SCRUM-352)** covers what jsdom cannot reach — real Leaflet initialisation, tile
  layers, the canvas capture behind PNG export and the base-map export restrictions — in
  `frontend/e2e/`, run by `cd frontend && npm run e2e` (Chromium only, network stubbed, throwaway
  database). Its CI job is non-blocking until it has a stable green history; make it required in branch
  protection then, and remove the flag at the same time. A red E2E stops a merge by rule even
  though branch protection cannot require it yet: the merge gate wants every check green, E2E
  included, and the job writes its outcome, ticket and failing specs into the run summary, so a
  failure is visible on an otherwise green run (SCRUM-425).
- **Dev tooling is audited too (SCRUM-419):** a high or critical advisory in `requirements-dev.txt` or in
  the npm development tree fails CI rather than waiting for Dependabot.
- **The rule files have their own test:** `backend/tests/test_ai_rules_sync.py` runs
  `python scripts/rules.py check` plus the cases the design named (a hand-edited vendored file, an
  unapproved override, an unknown stack) on a throwaway copy.
