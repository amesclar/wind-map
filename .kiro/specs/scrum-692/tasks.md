# SCRUM-692 — Tasks

Phase 0 is unblocked. Phase 2 onward waits for SCRUM-264 and SCRUM-266 (see `requirements.md` 5.1).

## Phase 0 — prove today's behaviour

- [x] 1. Pin the clocks and snapshot the five bodies and row sets.
  - Add `backend/tests/test_weather_parity.py` and `backend/tests/fixtures/parity/`.
  - Freeze `weather_service.time`, `grid_weather_service.time` and `model_info.datetime` at
    `2026-12-01T12:30Z`.
  - Regenerate once with `UPDATE_PARITY=1`, then prove a plain run passes.
  - _Requirements: 3.1, 3.2, 3.5_
  - _Files: `backend/tests/test_weather_parity.py`, `backend/tests/fixtures/parity/*.json`_

- [ ] 2. Record the planner's `/v1/conditions` snapshot in `sailboat-race-routing` when SCRUM-693
  starts (that repository's fixture, referenced here for the epic's parity pair).
  - _Requirements: 3.1_
  - _Files: SCRUM-693's repository_

## Phase 1 — the package exists

- [ ] 3. Create `packages/weather-core/` with `pyproject.toml`, `src/weather_core/` and `tests/`.
  - `name = "weather-core"`, `requires-python = ">=3.12"`, hatchling or setuptools src layout.
  - Add a smoke test that imports the package and asserts no `fastapi`/`backend.app` import.
  - _Requirements: 1.1, 1.3, 2.4_
  - _Files: `packages/weather-core/pyproject.toml`, `packages/weather-core/src/weather_core/__init__.py`_

- [ ] 4. Add `Profile`, the async client and the sync facade.
  - One policy path; the sync facade must not reimplement retries.
  - _Requirements: 2.2, 2.3_
  - _Files: `src/weather_core/profile.py`, `client.py`, `sync.py`_

- [ ] 5. Add the cache protocol, in-memory and schema-parameterised SQLite implementations.
  - Keep wind-map's table names and rounded keys configurable.
  - _Requirements: 2.1, 3.2_
  - _Files: `src/weather_core/cache/protocol.py`, `memory.py`, `sqlite.py`_

## Phase 2 — move the transport (after SCRUM-264/266)

- [ ] 6. Move `services/upstream.py` to `transport/retry.py`; re-export from the old path.
  - Move its tests unchanged; they must still pass.
  - _Requirements: 3.4, 4.1_
  - _Files: `backend/app/services/upstream.py` → `src/weather_core/transport/retry.py`_

- [ ] 7. Move the Open-Meteo client to `transport/http.py` + `providers/open_meteo.py`.
  - `get_json` takes `spend`/`on_response` from the Profile; `CoverageError`,
    `QuotaExceededError`, `quota_reset_at` and `retry_delay` keep their behaviour and messages.
  - _Requirements: 3.3, 3.4, 4.1_
  - _Files: `backend/app/services/open_meteo.py` → `src/weather_core/providers/open_meteo.py`_

## Phase 3 — move the policy

- [ ] 8. Move the catalogue type and horizon helpers to `policy/models.py`.
  - wind-map's list, aliases and metadata stay in `backend/app/model_catalogue.py`.
  - _Requirements: 2.1, 4.2_
  - _Files: `backend/app/model_catalogue.py` → `src/weather_core/policy/models.py`_

- [ ] 9. Move the time-window rule to `policy/window.py`, raising `TimeWindowError`.
  - `backend/app/services/time_window.py` becomes the FastAPI adapter with today's 422 details.
  - _Requirements: 2.4, 4.1_
  - _Files: `backend/app/services/time_window.py`, `src/weather_core/policy/window.py`_

## Phase 4 — move the providers and vectors

- [ ] 10. Move `forecast_parser.py` to `providers/forecast.py`.
  - Output models are package dataclasses; wind-map's `WeatherForecastPoint` is built by a mapping
    adapter, so response JSON is unchanged.
  - _Requirements: 3.1, 4.1_
  - _Files: `backend/app/services/forecast_parser.py` → `src/weather_core/providers/forecast.py`_

- [ ] 11. Move the vector helpers (current u/v blend, speed/direction) to `vectors/blend.py`.
  - _Requirements: 2.1_
  - _Files: `backend/app/services/currents_service.py`, `src/weather_core/vectors/blend.py`_

## Phase 5 — wire wind-map

- [ ] 12. Build wind-map's `Profile` from `config.py` and switch every import to the package.
  - Delete the duplicated bodies; leave one-line re-exports where a test patches the old name.
  - _Requirements: 1.1, 3.4, 4.1, 4.2_
  - _Files: `backend/app/config.py`, `backend/app/services/*`, `requirements.in`/`.txt` (workspace path)_

- [ ] 13. Keep the backend coverage gate green and confirm the parity goldens are untouched.
  - _Requirements: 3.1, 3.2, 4.3_
  - _Files: `.coveragerc`, `backend/tests/test_weather_parity.py`_

## Phase 6 — CI and docs

- [ ] 14. Add a CI job that installs and tests the package on 3.12 and 3.15, and lint it.
  - _Requirements: 1.3_
  - _Files: `.github/workflows/ci.yml`, `ruff.toml`_

- [ ] 15. Document the package and the seam.
  - `docs/product-requirements.md`: the shared weather layer, naming SCRUM-692.
  - `docs/development.md`: the package layout and how to run its tests; `docs/README.md` indexes it.
  - _Requirements: 1.2_
  - _Files: `docs/product-requirements.md`, `docs/development.md`, `docs/README.md`_

## Phase 7 — tag and consume

- [ ] 16. Cut `weather-core-v0.1.0` once the extraction is green, and verify an install from the
  pinned git URL with `#subdirectory=packages/weather-core`.
  - _Requirements: 1.2_
  - _Files: git tag only_

## Verification

- [ ] 17. Run the gates before pushing: `ruff check . && ruff format --check .`,
  `pytest --cov`, `python scripts/rules.py check`, and the package suite on 3.12/3.15.
  - _Requirements: 3.4, 4.3_
  - _Files: whole repository_
