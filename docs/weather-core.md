# Shared weather layer (weather-core)

`packages/weather-core/` is the weather plumbing wind-map no longer keeps to itself (SCRUM-692):
how an Open-Meteo request is built, retried and parsed, how far ahead each model reaches, what a
cache means, and how vector quantities are blended. The race planner adopts the same tagged package
in SCRUM-693.

## Why it exists

The planner and wind-map grew the same transport twice: the same retry budget, the same coverage
400, the same quota meaning, the same forecast parser and the same model horizons. A change to one
had to be made twice and drifted anyway. The package owns that duplication once; each application
keeps its routes, response models, database wiring, model list and domain policy.

## The seam: `Profile`

An application implements one `Profile`:

```python
from weather_core import Profile
from weather_core.policy.models import ModelCatalogue, ModelMetadata

profile = Profile(
    forecast_url="https://api.open-meteo.com/v1/forecast",
    marine_url="https://marine-api.open-meteo.com/v1/marine",
    elevation_url="https://api.open-meteo.com/v1/elevation",
    catalogue=ModelCatalogue(
        {"best_match": ModelMetadata(update_hours=1, update_cycles_utc=tuple(range(24)), horizon_hours=168)},
        default_model="best_match",
    ),
    spend=rate_limit.spend,  # one rate-limit token per upstream attempt
    on_response=lambda r: usage.record(r),  # one row per reply, retries included
    fallback_base_url=lambda: os.getenv("OPEN_METEO_FALLBACK_BASE_URL", ""),
)
```

Everything else has a working default: the timeouts, the retry budget, the messages, the forecast
shape and wind-map's default timezone. `Messages` is where an application changes wording, so
SCRUM-692 keeps wind-map's exact strings (decision D1) while the planner can use its own.

## Layout

| Module | What it owns |
| :--- | :--- |
| `transport/retry.py` | The attempt budget, retryable statuses, `Retry-After` and the retry hooks |
| `transport/http.py` | One pooled `httpx` client per event loop |
| `providers/open_meteo.py` | Request parameters, coverage/quota errors and the self-hosted fallback |
| `providers/forecast.py` | Pure parsing of a response into samples |
| `providers/marine.py` | Current-vector and wave parsers, the snapped-cell rule and the all-zero wave policy (SCRUM-696) |
| `providers/tides.py` | The three-day tide window, the datum constants and the parabola-refined extremes (SCRUM-696) |
| `providers/currents.py` | The CO-OPS `currents_predictions` request and parser: the signed `Velocity_Major` and the station's flood/ebb axis (SCRUM-716) |
| `providers/land.py` | The 1 km GLOBE land mask loader; the application passes its asset path |
| `policy/models.py` | The model catalogue type and the horizon helpers |
| `policy/window.py` | The forecast-hour rule, raising `TimeWindowError` instead of a 422 |
| `cache/` | The cache protocol, an in-memory cache and a schema-parameterised SQLite cache |
| `models/samples.py` | The provider-independent sample and parsed-forecast dataclasses |
| `models/marine.py` | Current, wave and tide values; a tide sample requires its datum |
| `vectors/` | Unit conversions and vector blending |

The package imports no `fastapi` and no `backend.app`; a smoke test starts a clean interpreter and
asserts that. `httpx` is its transport dependency, as it is for wind-map.

## How wind-map consumes it

- `backend/app/services/upstream.py`, `forecast_parser.py` and `time_window.py` are now thin
  re-exports or adapters, so every existing import and test patch still works.
- `backend/app/services/open_meteo.py` is the adapter from `config.py` and `open_meteo_config.py`:
  the URLs, timeouts, rate-limit token, usage log and environment-driven fallback base.
- `backend/app/services/forecast_cache.py` keeps wind-map's two tables and passes their schema to
  the package's SQLite cache, so the cache file and the rows are unchanged.
- `backend/app/model_catalogue.py` keeps the selectable list and metadata table; the horizon maths
  is the package's.
- `backend/app/services/currents_service.py`, `waves_service.py` and `tide_service.py` keep their
  Marine fetch, point cache and land-elevation test, and call the package for the parsers, the
  snapped-cell rule and the tide extremes. `land_mask.py` keeps the asset path and delegates the
  loader (SCRUM-696).

## What the package owns, and what it forbids (SCRUM-699)

The rule of thumb is that the package owns the part both applications would write the same way,
and only that part.

| Owns | Forbids |
| :--- | :--- |
| The HTTP client and its retry policy, `Retry-After`, timeouts and the quota/coverage errors | FastAPI or any other web route, middleware or response model |
| The request builders and parsers for its providers, and the sample shapes they return | A database file, a table or a migration; the application supplies the cache and its schema |
| The model catalogue *type* and the horizon and window helpers | The list of models an application offers, its default model or its labels |
| The cache protocol, the in-memory cache and the schema-parameterised SQLite cache | Deploy configuration, secrets, environment variables or a host name |
| The vector and unit maths, and the tide, wave and current-prediction providers | One application's station list, radii, thresholds, layer toggles or response wording |
| The pure chart maths in the sibling `packages/chart-render/` (SCRUM-697) | A provider choice made for both applications |

The two packages are siblings, not one: `weather-core` is the weather plumbing, `chart-render` is
the drawing maths both front ends share. They are tagged and pinned the same way.

## Where a rule lives (SCRUM-699)

| The question | The answer |
| :--- | :--- |
| How is a request retried, timed out or turned into a quota error? | `weather-core`'s `transport/` and `providers/open_meteo.py` |
| How does a provider payload become samples? | `weather-core`'s `providers/` |
| Which models, stations or points are asked, in what order? | The application, never the package |
| How long is a value cached, and in which table or file? | The application |
| What does the route return, and what does the page print? | The application |
| How is a barb, chevron or arrow drawn from the numbers? | `packages/chart-render/` |

## Who owns the source list (SCRUM-699)

**Each application owns its own source list; the package owns the parser, not the table.** The
model catalogue's *type* is shared, its *contents* are not: wind-map's come from
`backend/app/model_catalogue.py` and `config.py`, the planner's from its own `Profile` and station
constants. In the same way, the planner's `docs/weather-sources.md` is the planner's page: the
planner edits it when a source, a station or a verdict changes, and it describes what the planner
asks, not what the package can read. wind-map records its own sources in `docs/features.md` and
the requirements record.

That answers the question SCRUM-688 waited on: the source list is the planner's, and a package
release never silently changes it. What a release can change is a parser or a sample shape, which
each consumer sees through the pin bump below.

## Which policy each application keeps (SCRUM-699)

- **The planner** keeps the five San Juan CO-OPS stations and their depth bins, the 20 nm current
  radius and the 25 nm tide warning, its HRRR-then-GFS choice with the warned fallback, its 7-day
  request and 16-day horizon with no window that straddles now, the provenance it prints, its
  cache keys and lifetime, its spend counter and the 503 a spent quota produces.
- **wind-map** keeps its selectable model list and metadata, its Open-Meteo Marine current, wave
  and tide layers with their horizons, the grid density and the 1 km land mask, the layer toggles,
  its cache tables and 30-minute lifetime, and its own routes and response models.
- **Two services are two Open-Meteo clients.** wind-map and the planner each hold their own
  rate-limit token and count their own upstream spend; the package cannot merge two applications'
  budgets, and a shared parser does not make them one client.

## How a pin bump is done (SCRUM-699)

In this order, and one pull request per consumer:

1. Make the change in `packages/weather-core/` with its tests and docs, on a ticket branch.
2. Merge it into `develop`; the package job tests it in place.
3. Tag that merge commit `weather-core-vX.Y.Z` (annotated) and push the tag. A tag never points at
   a branch commit, and the tag's note names the provider it carries.
4. In the consumer, change the pin to the new tag and regenerate its lock.
5. Run that consumer's gates, then open its single pull request.

The two consumers pin in different ways:

- **wind-map** is the package's home, so it has no pin to bump: CI installs
  `./packages/weather-core[test]` and runs the suite on 3.12 and 3.15, which is its gate.
- **sailboat-race-routing** pins in `apps/api/pyproject.toml` as
  `weather-core @ git+https://github.com/amesclar/wind-map@<tag>#subdirectory=packages/weather-core`,
  with `uv.lock` recording the commit the tag resolved to. A bump changes the tag, regenerates the
  lock and runs the planner's gates.

The same two-repo flow applies to `chart-render`, except that the planner pins each of its files by
sha256 in `tools.lock` rather than installing it. The planner records the decision itself as ADR
0003 (SCRUM-699); this page is the wind-map half and will link it once it exists.

## Marine values and the tide datum (SCRUM-696)

The package also owns the two providers both applications had written twice:

- **One wave parser.** `parse_wave_series` reads a Marine hourly payload and skips missing hours.
  An all-zero series is *not* a parser refusal: `wave_series_warning` returns the land-cell warning
  as policy, so a genuinely calm cell and a land cell take different paths and the caller chooses
  what its response says.
- **One current-vector helper.** `current_value` and `current_hour_value` place the value at the
  model cell the API answered with, with `drop_snapped` and `drop_land` for the coastal rules.
- **One tide series.** `window_hours` is the previous/selected/following UTC day and
  `derive_extremes` refines a high or low with a three-point parabola. A `TideSample` (and every
  `TideExtreme`) requires a `datum`; `MSL_DATUM` and `MLLW_DATUM` name the two the applications
  use, and no height is ever converted between them.
- **One current-prediction parser (SCRUM-716).** `current_params` builds the CO-OPS
  `currents_predictions` datagetter query in GMT and knots for one station and depth bin, and
  `parse_currents` reads `current_predictions.cp` into a set and a drift: the sign of
  `Velocity_Major` chooses the station's published `meanFloodDir` (positive) or `meanEbbDir`
  (negative), and the magnitude is the drift. The recorded payloads carry no instantaneous
  `Direction`. The five San Juan stations, their bins, the 20 nm radius and the two-station
  vector blend stay with the planner, because that is its policy rather than the provider's.
- **One land mask loader.** `providers/land.py` reads the packed GLOBE asset the application
  supplies, fails open and logs once when it cannot. The 1.3 MB binary stays in wind-map's tree.

## Tests and parity

The package has its own suite under `packages/weather-core/tests/`. The CO-OPS provider is
checked against the weekend's recorded station PUG1703 payload in
`packages/weather-core/tests/fixtures/`, whose expected samples are the planner's own, so the
parse is proven without the network (SCRUM-716). The extraction is gated by
`backend/tests/test_weather_parity.py`, whose five goldens were captured before the move: the model
list, a cold point forecast, the cached point forecast, a grid and the rows both caches write. They
must match field for field, precision included.

```bash
pip install -e "./packages/weather-core[test]"
pytest packages/weather-core/tests
```

CI runs that suite on Python 3.12 and 3.15 (the interpreter wind-map's image uses), and lints the
package with the repository's ruff settings.

## Installing from git

```bash
pip install "weather-core @ git+https://github.com/amesclar/wind-map@weather-core-v0.2.1#subdirectory=packages/weather-core"
```

`weather-core-v0.1.0` is the extraction; `weather-core-v0.2.0` adds the shared marine and tide
providers of SCRUM-696; `weather-core-v0.2.1` adds the CO-OPS harmonic-current provider of
SCRUM-716. The planner pins `weather-core-v0.2.1` as of SCRUM-693, whose `uv.lock` records the
commit that tag resolved to (`4cee051`).
