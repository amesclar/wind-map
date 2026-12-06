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
| `policy/models.py` | The model catalogue type and the horizon helpers |
| `policy/window.py` | The forecast-hour rule, raising `TimeWindowError` instead of a 422 |
| `cache/` | The cache protocol, an in-memory cache and a schema-parameterised SQLite cache |
| `models/samples.py` | The provider-independent sample and parsed-forecast dataclasses |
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

## Tests and parity

The package has its own suite under `packages/weather-core/tests/`. The extraction is gated by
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
pip install "weather-core @ git+https://github.com/amesclar/wind-map@weather-core-v0.1.0#subdirectory=packages/weather-core"
```

The tag `weather-core-v0.1.0` is the version wind-map's extraction produced; SCRUM-693 pins it.
