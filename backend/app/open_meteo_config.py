"""Open-Meteo endpoints and provider timeouts (SCRUM-264).

Before this module every service hard-coded a public host, so pointing the app at a self-hosted
instance meant editing each call site. One place now derives the forecast, elevation, marine and
model-metadata URLs from two configurable bases. Geocoding stays its own URL: the self-hosted image
has no geocoding API.

Timeouts are configuration for the same reason. They are a property of the provider that answers:
the spike measured 30 to 80 ms on a warm instance and up to 133 s on a cold one, against the public
API's 15 s point and 20 s grid budgets.

With no variables set every value is today's, so the app behaves exactly as before.
"""

import os

DEFAULT_FORECAST_BASE_URL = "https://api.open-meteo.com"
DEFAULT_MARINE_BASE_URL = "https://marine-api.open-meteo.com"
DEFAULT_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"

BASE_URL_VARIABLE = "OPEN_METEO_BASE_URL"
MARINE_BASE_URL_VARIABLE = "OPEN_METEO_MARINE_BASE_URL"
GEOCODING_URL_VARIABLE = "OPEN_METEO_GEOCODING_URL"
# The self-hosted instance the client falls back to on 429/503 (SCRUM-266); unset means off.
FALLBACK_BASE_URL_VARIABLE = "OPEN_METEO_FALLBACK_BASE_URL"


def normalize_base(value: str | None, default: str) -> str:
    """A configured host with no trailing slash; blank or whitespace falls back to `default`."""
    return ((value or "").strip() or default).rstrip("/")


def open_meteo_urls(forecast_base: str | None = None, marine_base: str | None = None) -> dict[str, str]:
    """Every Open-Meteo URL, derived from the two bases.

    Passing a base uses it; passing None reads the environment. The model-metadata entry keeps its
    `{model}` placeholder, because one template serves every model.
    """
    forecast = normalize_base(
        os.getenv(BASE_URL_VARIABLE) if forecast_base is None else forecast_base,
        DEFAULT_FORECAST_BASE_URL,
    )
    marine = normalize_base(
        os.getenv(MARINE_BASE_URL_VARIABLE) if marine_base is None else marine_base,
        DEFAULT_MARINE_BASE_URL,
    )
    return {
        "base": forecast,
        "marine_base": marine,
        "forecast": f"{forecast}/v1/forecast",
        "elevation": f"{forecast}/v1/elevation",
        "model_availability": f"{forecast}/data/{{model}}/static/meta.json",
        "marine": f"{marine}/v1/marine",
        "geocoding": normalize_base(os.getenv(GEOCODING_URL_VARIABLE), DEFAULT_GEOCODING_URL),
    }


_URLS = open_meteo_urls()

# Re-exported by `config`, which stays the one import site for the services.
OPEN_METEO_BASE_URL = _URLS["base"]
OPEN_METEO_MARINE_BASE_URL = _URLS["marine_base"]
OPEN_METEO_FORECAST_URL = _URLS["forecast"]
OPEN_METEO_ELEVATION_URL = _URLS["elevation"]
OPEN_METEO_MARINE_URL = _URLS["marine"]
OPEN_METEO_GEOCODING_URL = _URLS["geocoding"]
MODEL_AVAILABILITY_URL = _URLS["model_availability"]


def positive_float(value: str | None, default: float) -> float:
    """`value` as a positive float, or `default` when it is unset, invalid or zero/negative."""
    try:
        parsed = float((value or "").strip())
    except TypeError, ValueError:
        return default
    return parsed if parsed > 0 else default


def timeout_seconds(name: str, default: float) -> float:
    """A provider timeout from `name` in the environment; unset or invalid keeps `default`."""
    return positive_float(os.getenv(name), default)
