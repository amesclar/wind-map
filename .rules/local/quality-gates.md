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
