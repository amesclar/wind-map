# SCRUM-696 — Share one tide and wave implementation and name the chart datum on every sample

## Goal

One implementation of the tide series and one of the wave series, shared, with the datum difference
named once instead of being two private conventions. The wind-map half lands the providers in
`weather-core` and makes wind-map consume them; the planner's adoption is the remaining half of the
same ticket, in the planner's repository.

## Scope boundary

Moves behind `weather-core`'s `providers` layer: the wave parser, the current-vector helper, the
land mask loader, the three-day tide window and the refined tide extremes. The tide sample model
requires its datum.

Stays in wind-map: the SQLite point caches (`grid_currents_cache`, `grid_waves_cache`,
`tide_point_cache`), the Open-Meteo fetch orchestration and usage log, the elevation land test for
currents and the point tide, the response models and the routes. The 1 km GLOBE asset stays at
`backend/app/data/land_mask_1km.bin.z`; the package takes the path.

Out of scope here: the planner's `app/weather.py` changes, its response wording, its CO-OPS client
and its wave panel. This branch produces tag `weather-core-v0.2.0` for that work to pin.

## Requirements

### 1. One implementation in the package

- 1.1 `weather_core.providers.marine` shall hold the current and wave parsers at a model cell, the
  great-circle/snapped-cell helpers, `parse_wave_series` for a whole hourly payload, and
  `wave_series_warning` for the all-zero policy.
- 1.2 `parse_wave_series` shall skip missing heights and raise only when no hour is usable; it shall
  not refuse an all-zero series.
- 1.3 `weather_core.providers.tides` shall hold `MSL_DATUM`, `MLLW_DATUM`, `window_hours` and
  `derive_extremes`; every `TideSample` and `TideExtreme` shall require a `datum`.
- 1.4 `weather_core.providers.land` shall load the packed GLOBE mask from a caller-supplied path,
  fail open when it is missing, corrupt or truncated, and log once.
- 1.5 The package shall import no application module, and the package version shall be `0.2.0`.

### 2. wind-map consumes it without changing its API

- 2.1 `currents_service` and `waves_service` shall import the value types and parsers from the
  package while keeping their caches, fetch calls and response models.
- 2.2 `tide_service` shall import the series type, window and extremes; its response shall keep
  `datum: "msl"` and the same heights and times.
- 2.3 `land_mask` shall keep `MASK_PATH`, `_bits`, `available`, `is_land` and `reset_cache`, and
  delegate to the package.
- 2.4 The tide pop-up shall print the datum the response carries instead of a hardcoded "MSL".
- 2.5 The tide and wave tests shall pass unchanged, and the currents and land-mask tests too.

### 3. Verified

- 3.1 The package's suite shall cover the parsers, the policy, the datum requirement, the window,
  the refined extremes and the loader's fail-open paths.
- 3.2 `ruff check .`, `ruff format --check .`, `pytest --cov` (gate 97) and the frontend gates shall
  exit 0.

### 4. Released for the planner

- 4.1 WHEN the branch merges THEN an annotated tag `weather-core-v0.2.0` shall point at the merge
  commit, and the package's install line in the docs shall name it.
