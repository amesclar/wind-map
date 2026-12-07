<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/local/quality-gates.md and .rules/prose/quality-gates.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Quality gates here (this repository)

The core rules set the policy and the `python-react` profile sets the commands. These are this
repository's numbers and jobs.

- **Coverage baselines (SCRUM-349):** as of 2026-11-29 the backend measures 97.30% against a `fail_under`
  of 97 in `.coveragerc`, and the frontend 94.31 / 87.37 / 93.25 / 96.04 across statements / branches /
  functions / lines against 94 / 87 / 93 / 96 in `vitest.config.ts`. Both sit at the baseline rounded
  down, so they fail on a drop instead of tolerating one.
- **The end-to-end suite (SCRUM-352)** covers what jsdom cannot reach - real Leaflet initialisation, tile
  layers, the canvas capture behind PNG export and the base-map export restrictions - in `frontend/e2e/`,
  run by `cd frontend && npm run e2e`. Its CI job is non-blocking until it has a stable green history; a
  red E2E still stops a merge by rule, because the merge gate wants every check green.
- **Dev tooling is audited too (SCRUM-419):** a high or critical advisory in `requirements-dev.txt` or in
  the npm development tree fails CI rather than waiting for Dependabot.- **`packages/weather-core` is gated on its own:** `ruff check packages/weather-core`,
  `ruff format --check packages/weather-core` and `pytest packages/weather-core/tests`, installed from
  its own pins (`pip install "./packages/weather-core[test]"`), because it is a package with its own
  release rather than part of the backend tree the profile's commands cover.

## How it works

The numbers are the point of these rules, and their history explains why some of them look the way they
do.

The end-to-end suite runs Chromium only, against a network-stubbed server and a throwaway database: it is
slow enough that it cannot gate every merge yet, so its job stays advisory until it has a stable green
history, and the plan is to make it required in branch protection at that point and remove the flag in the
same change (SCRUM-425). Branch protection cannot require a non-blocking job, so the merge gate is the
enforcement meanwhile: a red E2E stops a merge by rule even though no check enforces it. The job writes
its outcome, the ticket and the failing specs into the run summary, so a failure is visible on a run that
otherwise looks green.

The rule-file test runs on a throwaway copy so it can break things on purpose: a hand-edited vendored
file, an unapproved override and an unknown stack each have to fail `check`, and a copy that cannot fail
them is not protecting anything.
`backend/tests/test_ai_rules_sync.py` is the rule files' own test: it runs `python scripts/rules.py check`
and the cases the design named, so a green run of the suite means the pin, the overrides and the stack
were all exercised rather than assumed.
