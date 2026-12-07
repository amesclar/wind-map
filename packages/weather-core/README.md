# weather-core

The weather plumbing shared by wind-map and the race planner (SCRUM-692): how an Open-Meteo
request is built, retried and parsed, how far ahead each model reaches, what a cache means, and
how vector quantities are blended.

An application supplies one `Profile` and keeps its own routes, response models, database wiring
and domain policy.

```python
from weather_core import Profile, WeatherClient
from weather_core.policy.models import ModelCatalogue, ModelMetadata

profile = Profile(
    forecast_url="https://api.open-meteo.com/v1/forecast",
    marine_url="https://marine-api.open-meteo.com/v1/marine",
    elevation_url="https://api.open-meteo.com/v1/elevation",
    catalogue=ModelCatalogue(
        {"best_match": ModelMetadata(update_hours=1, update_cycles_utc=tuple(range(24)), horizon_hours=168)},
        default_model="best_match",
    ),
)

forecast = await WeatherClient(profile).forecast(48.29, -122.61, "best_match")
```

`SyncWeatherClient` runs the same coroutines for a caller that has no event loop; it raises a
clear `RuntimeError` inside one instead of starting a second loop.

## Layout

| Module | What it owns |
| :--- | :--- |
| `transport/retry.py` | The attempt budget, retryable statuses, `Retry-After` and the retry hooks |
| `transport/http.py` | One pooled `httpx` client per event loop |
| `providers/open_meteo.py` | Open-Meteo request parameters, quota/coverage errors and the self-hosted fallback |
| `providers/forecast.py` | Pure parsing of an Open-Meteo response into samples |
| `providers/marine.py` | Current-vector and wave parsers, the land-snapped rule and the all-zero wave policy (SCRUM-696) |
| `providers/tides.py` | The three-day tide window, datum constants and the parabola-refined extremes (SCRUM-696) |
| `providers/currents.py` | The CO-OPS harmonic-current request and parser: signed `Velocity_Major`, set from the station's flood/ebb axis (SCRUM-716) |
| `providers/land.py` | The 1 km GLOBE land mask loader; the application supplies the asset path |
| `policy/models.py` | The model catalogue type and the horizon helpers |
| `policy/window.py` | The forecast-hour rule, without FastAPI |
| `cache/` | The cache protocol, an in-memory cache and a schema-parameterised SQLite cache |
| `models/samples.py` | The provider-independent sample and parsed-forecast dataclasses |
| `models/marine.py` | Current, wave and tide values; a tide sample requires its datum |
| `vectors/` | Unit conversions and vector blending |

The package never imports `fastapi`, `backend.app` or any other application module. `httpx` is its
transport dependency, as it is for the applications.

## Tests

```bash
pip install -e ".[test]"
pytest
```

The suite runs on Python 3.12 and on the interpreter wind-map's image uses (`python:3.15-alpine`).

## Installing from git

```bash
pip install "weather-core @ git+https://github.com/amesclar/wind-map@weather-core-v0.2.1#subdirectory=packages/weather-core"
```
