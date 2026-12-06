# SCRUM-692 — Design

## Overview

`weather-core` is a Python package that owns the parts both apps duplicated: how an Open-Meteo
request is built, retried, parsed and shaped into samples, how far ahead each model reaches, what a
cache means, and how vector quantities are blended. An application supplies a `Profile` and keeps
its own routes, response models, database wiring and domain policy.

The extraction is a move, not a rewrite. Every function keeps its name where wind-map imports it,
or gets a one-line adapter, and the parity harness from phase 0 decides whether a change is allowed.

## Package layout

```
packages/weather-core/
  pyproject.toml            name = "weather-core", requires-python = ">=3.12", src layout
  src/weather_core/
    __init__.py             public surface: WeatherClient, SyncWeatherClient, Profile
    transport/
      retry.py              wind-map's services/upstream.py: RetryPolicy, retry_delay, fetch, fetch_json
      http.py               the pooled client + close, translated from services/open_meteo.py
    providers/
      open_meteo.py         forecast_params, get_json, CoverageError, QuotaExceededError, quota_reset_at
      forecast.py           services/forecast_parser.py: FORECAST_VARIABLES, parse_forecast, ParsedForecast
      README.md             what a provider adapter must supply
    policy/
      models.py             model_catalogue type: ModelCatalogue, ModelMetadata, horizon helpers
      window.py             services/time_window.py without FastAPI: WindowPolicy, TimeWindowError
    cache/
      protocol.py           Cache protocol + CachedForecast
      memory.py             in-memory implementation
      sqlite.py             schema-parameterised SQLite implementation
    models/
      samples.py            WeatherSample / GridSample / TideSample? (0.1.0: weather + grid only)
    vectors/
      blend.py              u/v components, vector blend, speed/direction
```

`packages/weather-core/tests/` mirrors the modules. The package has no `httpx`-free requirement: it
keeps `httpx` as its transport dependency, exactly as wind-map does today.

## The Profile seam

```python
@dataclass(frozen=True)
class Profile:
    forecast_url: str
    marine_url: str
    elevation_url: str
    geocoding_url: str | None
    model_availability_url: str | None
    catalogue: ModelCatalogue
    timeouts: Timeouts           # point, grid, marine, elevation, geocoding
    retries: int
    messages: Messages           # quota, coverage, upstream — wind-map's strings by default
    cache: CacheFactory          # SQLite file + table mapping, or in-memory
    spend: Callable[[], None] | None
    on_response: Callable[[httpx.Response], None] | None
```

wind-map builds one Profile in `backend/app/config.py` (or a new `backend/app/weather_profile.py`)
from today's constants; the planner builds its own in SCRUM-693. Nothing else in an app is required
for the package to work.

## Seams that need care

1. **`time_window.py` raises `fastapi.HTTPException`.** The package raises `TimeWindowError` carrying
   `code` (`not_aware`, `not_hour_aligned`, `in_the_past`, `beyond_horizon`), `message` and the
   horizon; wind-map's `validate_forecast_time` becomes a thin adapter that re-raises the same 422
   detail strings. Parity is checked by the existing `test_api.py`/`test_grid_api.py` cases.
2. **`open_meteo.get_json` charges `rate_limit.spend` and records `open_meteo_usage.record`.** Both
   become Profile callbacks (`spend`, `on_response`). wind-map passes today's functions, so the
   usage log and rate limiter are unchanged.
3. **Caches are table-shaped.** `forecast_cache.py` and `grid_weather_cache.py` write wind-map's own
   tables. The package's SQLite cache takes a table + column mapping, so wind-map keeps the same file
   and the same rows; an app that wants one row-per-payload uses the default mapping.
4. **Model list vs. model type.** Only the type and the horizon/cadence helpers move. wind-map's
   `AVAILABLE_MODELS` and `MODEL_METADATA` stay in `backend/app/model_catalogue.py` and populate the
   Profile's catalogue.
5. **`model_availability`** stays app-side in 0.1.0: it is HTML-free JSON but wind-map-specific
   freshness policy. The package accepts the URL so a later ticket can move it without a new seam.

## Sync facade

`SyncWeatherClient` runs the same coroutines with `asyncio.run` only when no loop is running, and
raises a clear `RuntimeError` when called from inside one. It is thin: no second policy path, so the
parity tests exercise the same code as the async client.

## Parity harness (phase 0)

`backend/tests/test_weather_parity.py` pins every clock a body reads
(`weather_service.time`, `grid_weather_service.time`, `model_info.datetime`) to
`2026-12-01T12:30Z` and stores golden JSON under `backend/tests/fixtures/parity/`:

- `models.json` — `GET /api/weather/models`
- `point-forecast.json` — cold `GET /api/weather/point`
- `point-forecast-cached.json` — the same request served from `point_weather_cache`
- `grid.json` — `GET /api/weather/grid` over a 2×2 box
- `cached-rows.json` — the `point_weather_cache` and `grid_weather_cache` rows both requests wrote

Regenerating a golden is deliberate: `UPDATE_PARITY=1 pytest backend/tests/test_weather_parity.py`,
and the diff is reviewed as a behaviour change. The planner's `/v1/conditions` snapshot is captured
in SCRUM-693, in that repository.

## Files to change

| Today | After |
| --- | --- |
| `backend/app/services/upstream.py` | `packages/weather-core/src/weather_core/transport/retry.py` (re-exported by the old path) |
| `backend/app/services/open_meteo.py` | `transport/http.py` + `providers/open_meteo.py`, with `spend`/`on_response` from the Profile |
| `backend/app/services/forecast_parser.py` | `providers/forecast.py` |
| `backend/app/services/time_window.py` | `policy/window.py` + a FastAPI adapter in `backend/app/services/time_window.py` |
| `backend/app/model_catalogue.py` | type + helpers to `policy/models.py`; the wind-map tables stay |
| `backend/app/services/forecast_cache.py` | protocol + memory + SQLite in `cache/`; wind-map's tables via the mapping |
| `backend/app/units.py` (conversions) | `vectors/` for vector maths; display conversions stay app-side |
| `backend/app/services/currents_service.py` | its u/v blend moves to `vectors/blend.py` (SCRUM-696 completes this) |

`ruff.toml`, `.coveragerc` (`source = backend/app` keeps the gate on the app), `.github/workflows/`
(a job that installs the package on 3.12 and 3.15 and runs its tests), and `docs/` need the matching
edits in the same change.

## Risks

- **Cache-key drift.** The planner samples route nodes; wind-map rounds coordinates. The mapping must
  preserve wind-map's rounded keys, and a parity test on `cached-rows.json` catches a change.
- **Error-shape drift.** The FastAPI adapter, not the package, must keep the 502/503/404 details.
- **Ordering.** SCRUM-264/266 touch `config.py` and `open_meteo.get_json`; doing the transport move
  first would conflict, which is why the ticket forbids running them in parallel.
- **Coverage.** Moving code out of `backend/app` removes it from the backend denominator; the package
  gets its own 100%-style suite so nothing is lost.

## Correctness properties

- P1 (1.1, 2.4): importing `weather_core` in a clean interpreter imports no `fastapi` and no
  `backend.app`.
- P2 (3.1, 3.2): the five goldens match byte for byte.
- P3 (3.3): a 429 without `Retry-After` and one with it produce the same `reset_at` and message as
  today's `test_open_meteo.py`.
- P4 (3.4, 4.3): the whole backend suite and `pytest --cov` pass with the package on the path.
- P5 (1.3): the package suite passes on 3.12 and 3.15.
