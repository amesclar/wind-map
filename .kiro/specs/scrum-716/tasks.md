# SCRUM-716 — Tasks

## 1. Provider

- [x] 1.1 Add `CurrentSample(time, set_deg, drift_knots)` to
  `packages/weather-core/src/weather_core/models/marine.py`.
- [x] 1.2 Add `packages/weather-core/src/weather_core/providers/currents.py` with `COOPS_URL`,
  `current_params` and `parse_currents`.
- [x] 1.3 Re-export the three names from `providers/__init__.py`.

## 2. Tests and fixture

- [x] 2.1 Copy the planner's recorded `currents-PUG1703.json` into
  `packages/weather-core/tests/fixtures/`.
- [x] 2.2 Add `tests/test_core_currents.py`: the exact planner samples, the sign rule over every
  hour, payload order, the datagetter query, the skipped hours and the named refusals.
- [x] 2.3 Run the package suite and the repository gates (see 4.1).

## 3. Documentation

- [x] 3.1 Add the module row and the rule to `docs/weather-core.md`; update the install example
  and the tag history.
- [x] 3.2 Add the module row and the tag to `packages/weather-core/README.md`.
- [x] 3.3 Add the `+` implementation note under the requirements record's `shared weather layer`.

## 4. Verification and release of the package

- [x] 4.1 `ruff check .`, `ruff format --check .`, `pytest --cov` and
  `pytest packages/weather-core/tests` all exit 0.
- [ ] 4.2 Open the pull request into `develop` and merge it once every check is green.
- [ ] 4.3 Tag the `develop` merge commit `weather-core-v0.2.1` (annotated) and push the tag.
- [ ] 4.4 Comment the merge hash and the tag on SCRUM-716, so SCRUM-693 can pin it.

## 5. Not here

- [ ] 5.1 The planner's dependency bump and its import switch (SCRUM-693 resumes).
- [ ] 5.2 The five stations, their bins, the 20 nm radius and the two-station blend.
