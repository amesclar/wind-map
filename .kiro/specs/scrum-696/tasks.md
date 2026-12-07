# SCRUM-696 — Tasks

## 1. Package

- [x] 1.1 Add `models/marine.py` with the current/wave values, the tide height, and the tide sample
  and extreme that require a datum.
- [x] 1.2 Add `providers/marine.py`: cell parsers for current and wave, `parse_wave_series`,
  `wave_series_warning`, `distance_km`, `drop_snapped`, `drop_land`.
- [x] 1.3 Add `providers/tides.py`: `MSL_DATUM`, `MLLW_DATUM`, `stamp`/`parse_stamp`,
  `window_hours`, `derive_extremes` with the parabola.
- [x] 1.4 Add `providers/land.py`: `mask_index`, `bits`, `preload`, `available`, `is_land`,
  `reset_cache`, taking the asset path.
- [x] 1.5 Export the new names and bump the package to 0.2.0; update its README and install tag.

## 2. wind-map adapters

- [x] 2.1 `currents_service.py` uses the package value and parsers; the cache, elevation test and
  response models stay.
- [x] 2.2 `waves_service.py` uses the package value, parsers, distance and drop rules; keeps
  `land_tolerance_km` and re-exports `distance_km`.
- [x] 2.3 `tide_service.py` uses the package `Height`, window, stamps and extremes; `DATUM` stays
  `msl` and the response models are unchanged.
- [x] 2.4 `land_mask.py` keeps its public surface and delegates the loader.
- [x] 2.5 `tideBlock.ts` prints the response's datum instead of the literal `MSL`.

## 3. Tests and gates

- [x] 3.1 Package tests: marine parsers/policy, tide datum/window/extremes, land fail-open.
- [x] 3.2 `ruff check .`, `ruff format --check .`, `pytest --cov` (97.37 %), frontend lint,
  typecheck and coverage.
- [ ] 3.3 CI green: Backend, Frontend, Docker image, both CodeQL analyses, weather-core 3.12/3.15,
  E2E, tools pin, rules check.

## 4. Release of the shared package

- [ ] 4.1 Merge the PR into `develop` and comment the merge hash on SCRUM-696.
- [ ] 4.2 Tag the merge commit `weather-core-v0.2.0` (annotated) and push the tag.
- [ ] 4.3 Rebuild the local container and check `/api/health` and `/api/config`.

## 5. Not here

- [ ] 5.1 Planner adoption: CO-OPS and Marine wave parsing through the package, the policy warning
  on its response, and its `tools.lock`/git pin move to `weather-core-v0.2.0`.
