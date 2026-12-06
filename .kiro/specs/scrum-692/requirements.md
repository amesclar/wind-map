# SCRUM-692 — Extract weather-core and prove parity

## Goal

Move the weather plumbing that wind-map owns into `packages/weather-core/` in this repository and
make wind-map consume it with no observable change. SCRUM-693 then adopts the same tagged package in
the race planner.

## Scope boundary

Moves: the Open-Meteo transport and retry policy, the request builders and parsers, the model
catalogue *type* and horizon helpers, the time-window policy, the cache protocol with its SQLite and
in-memory implementations, and the vector helpers.

Stays in wind-map: every HTTP route and response model, the cache file and its tables, grid density
and sampling, the selectable model list, the export capture, and all domain services that are not
weather transport.

Out of scope: the planner change (SCRUM-693), a monorepo, a runtime call between services, a shared
database, and any change to a route's JSON, status codes or messages.

## Requirements

### 1. The package exists and is consumable

- 1.1 WHEN the extraction is complete THEN `packages/weather-core/` shall hold `pyproject.toml`
  (`name = "weather-core"`, `requires-python = ">=3.12"`), `src/weather_core/` and `tests/`.
- 1.2 The package shall be installable from a pinned git dependency at tag `weather-core-v0.1.0`
  with `#subdirectory=packages/weather-core`.
- 1.3 WHEN the package's own suite runs THEN it shall pass on Python 3.12 and on the interpreter
  wind-map's image uses (`python:3.15-alpine` in `Dockerfile`).

### 2. The shape is the one the ticket names

- 2.1 The package shall be laid out as `transport`, `providers`, `policy`, `cache`, `models` and
  `vectors`.
- 2.2 `Profile` shall be the only seam an application implements: base URLs, timeouts, horizon,
  cache backend, and the per-app message strings.
- 2.3 The package shall expose one async client and a thin sync facade over the same policy core.
- 2.4 The package shall not import `fastapi`, `backend.app` or any other wind-map module.

### 3. Parity is proven, not asserted

- 3.1 WHEN the model list (`GET /api/weather/models`), a cold point forecast, a cached point
  forecast and a grid response are requested THEN each body shall equal the golden snapshot captured
  before the move, field for field, precision included.
- 3.2 The rows written by `point_weather_cache` and `grid_weather_cache` shall equal the snapshot
  captured before the move, in the same database file and the same tables.
- 3.3 `Retry-After` parsing and the quota-exhausted error shall keep wind-map's exact messages and
  the `open_meteo_quota_exhausted` payload with its reset instant.
- 3.4 WHEN the extraction is complete THEN every existing backend test file shall pass unchanged,
  the quota and retry tests included.
- 3.5 No test in either suite shall assert only that a mock was called; the parity tests assert the
  produced body.

### 4. wind-map keeps its behaviour

- 4.1 `backend/app/services/` shall contain no duplicated weather transport, parser or policy code
  after the move.
- 4.2 The cache path, the cache tables, the grid density, the model list and the export capture
  shall not change.
- 4.3 The backend coverage gate (`fail_under = 97`, `source = backend/app`) shall stay green.

### 5. Ordering

- 5.1 SCRUM-264 and SCRUM-266 edit the transport being extracted; they shall be settled first or
  folded into this ticket before the transport move starts, and shall not run in parallel with it.
- 5.2 Phase 0 (the parity harness) may run before them because it changes no transport code.

## Decisions

- **D1 — messages.** `Retry-After` parsing and `QuotaExceededError` keep wind-map's exact messages
  and reset-time behaviour. Parity wins; the planner adapts its own wording in SCRUM-693.
- **D2 — upstream-spend counter.** Deferred to SCRUM-693 (item 2 of the epic), so `weather-core`
  0.1.0 exposes the `on_response` hook and the app supplies the recorder. This keeps 0.1.0 free of
  wind-map's SQLite usage log and keeps the tag focused on parity.
- **D3 — ordering.** The transport move waits for SCRUM-264/SCRUM-266; the parity harness and the
  package skeleton do not.
