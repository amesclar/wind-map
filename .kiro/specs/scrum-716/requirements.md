# SCRUM-716 — Share the CO-OPS harmonic-current provider in weather-core

## Goal

The race planner's last parser can leave `apps/api/app/weather.py`: the CO-OPS
`currents_predictions` request and payload reader move into `packages/weather-core`, with a
recorded payload proving the parse, so the planner's next change is a dependency bump rather than
another extraction.

## Scope boundary

Moves into `packages/weather-core/`:

- `providers/currents.py`: `COOPS_URL`, `current_params(station, bin, start, end, *, application)`
  and `parse_currents(payload, station)`.
- `models/marine.py`: `CurrentSample(time, set_deg, drift_knots)`.
- A recorded CO-OPS payload under `tests/fixtures/` and its tests.

Stays in the planner, because it is its policy rather than the provider's: the five San Juan
stations (`PUG1703`, `PUG1718`, `PUG1717`, `PUG1721`, `PUG1724`) with their depth bins, the 20 nm
radius and the two-station vector blend.

Not in this ticket: the planner's import and `uv.lock` bump (SCRUM-693 resumes), and its release
of the old parser. No planner file is touched.

## Requirements

### 1. The provider exists in the package

- 1.1 WHEN the package is imported THEN `weather_core.providers.currents` shall expose `COOPS_URL`,
  `current_params` and `parse_currents`, and `weather_core.providers` shall re-export them.
- 1.2 `current_params` shall build the datagetter query the planner documents: `product`,
  `application`, `begin_date`, `end_date`, `station`, `time_zone=gmt`, `units=english`,
  `interval=60`, `bin` and `format=json`.
- 1.3 `parse_currents` shall return `CurrentSample` values in payload order, with the time in UTC,
  the drift rounded to two decimals, and the set in `[0, 360)`.

### 2. Parity with the planner's parser

- 2.1 WHEN the recorded PUG1703 payload is parsed THEN the samples shall be the planner's own:
  the same 48 hours, the same sets and the same drifts.
- 2.2 Positive `Velocity_Major` shall use the station's `meanFloodDir`; negative shall use
  `meanEbbDir`; the magnitude shall be the drift. The recorded payloads carry no `Direction`.
- 2.3 An hour with no velocity or no published axis shall be skipped; a payload with no usable
  hour shall raise `ValueError` naming the station; a payload that is not one shall be refused by
  name in the package's sentence style.

### 3. One implementation, no second copy

- 3.1 The package shall be the only CO-OPS current parser in either repository; wind-map's own
  currents are Open-Meteo Marine and are unchanged.
- 3.2 No file under `sailboat-race-routing` shall be edited by this ticket.

### 4. Gates and tag

- 4.1 The backend and package gates shall exit 0: `ruff check`, `ruff format --check`,
  `pytest --cov` and the package suite.
- 4.2 WHEN the branch merges THEN an annotated tag `weather-core-v0.2.1` shall point at the merge
  commit on `develop`, its note naming the provider and saying the planner pins it next.
