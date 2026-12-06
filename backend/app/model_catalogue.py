"""The weather-model catalogue: what can be selected, and when each run is published.

Separated from `config.py` (SCRUM-367) because the table is content — a new model or a retuned
horizon is an edit here and a line in `docs/features.md`, not a settings change. `config.py`
re-exports every name so `from backend.app.config import MODEL_METADATA` keeps working.
"""

from backend.app.open_meteo_config import MODEL_AVAILABILITY_URL  # noqa: F401 - re-exported
from weather_core.policy.models import ModelCatalogue, ModelMetadata

# Models served by a provider other than Open-Meteo. The wind grid asks Open-Meteo for its
# default instead of sending an id Open-Meteo does not know (SCRUM-106).
NWS_MODEL = "nws_ndfd"
PROVIDER_ONLY_MODELS = frozenset({NWS_MODEL})

# Supported weather models
AVAILABLE_MODELS = [
    {"id": "best_match", "name": "Open-Meteo (Best Match)"},
    {"id": "ecmwf_ifs", "name": "ECMWF IFS HRES 9 km"},
    {"id": "ecmwf_aifs025_single", "name": "ECMWF AIFS (AI)"},
    {"id": "gfs_seamless", "name": "NOAA GFS Seamless"},
    {"id": "ncep_rrfs_north_america", "name": "RRFS (North America)"},
    {"id": "gem_seamless", "name": "CMC GEM Seamless"},
    {"id": "icon_seamless", "name": "DWD ICON Seamless"},
    {"id": NWS_MODEL, "name": "NOAA NWS NDFD"},
]
MODEL_IDS = frozenset(m["id"] for m in AVAILABLE_MODELS)
# Retired model ids are answered as their replacement for one release (SCRUM-226), so a cached
# frontend that still sends `ecmwf_ifs04` gets ECMWF values instead of a 422.
MODEL_ALIASES: dict[str, str] = {"ecmwf_ifs04": "ecmwf_ifs"}
DEFAULT_MODEL = "best_match"  # Open-Meteo picks the best model; no `models` param is sent
DEFAULT_TIMEZONE = "America/Los_Angeles"  # Pacific, per requirements

# Forecast shape: 16 slices every 3 hours = 48 hours, starting at the current hour.
FORECAST_POINTS = 16
FORECAST_STEP_HOURS = 3
# Hourly data starts at local midnight, so the last slice can be up to
# 23 + (16 - 1) * 3 = 68 hours in; 4 days (96 hours) covers that with a margin.
FORECAST_DAYS = 4
if not 23 + (FORECAST_POINTS - 1) * FORECAST_STEP_HOURS < FORECAST_DAYS * 24:
    raise ValueError("FORECAST_DAYS too small for FORECAST_POINTS and FORECAST_STEP_HOURS")

# Per-model forecast metadata (SCRUM-115). The UI shows the update cadence, the time horizon and
# the derived run times, and `/api/weather/grid?time=` only accepts hours inside the selected
# model's horizon. This table is the single source of truth since the static model guide was
# removed (SCRUM-232); each entry names the Open-Meteo doc page its cadence and horizon come from.
# Horizons are capped at Open-Meteo's 16-day maximum.
MODEL_METADATA: dict[str, dict[str, object]] = {
    # Composite: Open-Meteo's documented 7-day default (https://open-meteo.com/en/docs).
    "best_match": {"update_hours": 1, "update_cycles_utc": list(range(24)), "horizon_hours": 168},
    # https://open-meteo.com/en/docs/ecmwf-api — IFS HRES 9 km, 6-hourly, 15 days.
    "ecmwf_ifs": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 360},
    # https://open-meteo.com/en/docs/ecmwf-api — AIFS 0.25° (SCRUM-227): 6-hourly cycles and
    # natively 6-hourly steps, which Open-Meteo interpolates to hourly; no wind gusts at all.
    "ecmwf_aifs025_single": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 360},
    # https://open-meteo.com/en/docs/gfs-api — GFS, 6-hourly, 16 days.
    "gfs_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 384},
    # https://open-meteo.com/en/docs/gfs-api — NOAA RRFS North America (SCRUM-231), NOAA's
    # successor to HRRR/NAM: 13 km, hourly values on 6-hourly cycles, documented 84 h. The last
    # hours can still be null until the next cycle publishes (measured 79 h on 2026-11-26), and
    # the grid only covers North America (SCRUM-229); the label says so.
    "ncep_rrfs_north_america": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 84},
    # https://open-meteo.com/en/docs/gem-api — seamless blend (SCRUM-228) of the 12-hourly global
    # GEM with the 6-hourly regional RDPS and HRDPS runs; Open-Meteo caps the API at 10 days.
    "gem_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 240},
    # https://open-meteo.com/en/docs/dwd-api — ICON global, 6-hourly, 7.5 days.
    "icon_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 180},
    # NDFD grids are re-issued hourly (measured `updateTime` 19:51 UTC at SEW, 19:15 UTC at KEY on
    # 2026-11-25) rather than on fixed cycles, and reach 7.5 to 8 days; 7 days is safe for every
    # office and covers the app's 48-hour window twice over (SCRUM-245).
    "nws_ndfd": {"update_hours": 1, "update_cycles_utc": list(range(24)), "horizon_hours": 168},
}
if set(MODEL_METADATA) != MODEL_IDS:
    raise ValueError("MODEL_METADATA must describe every entry in AVAILABLE_MODELS")

# Model publication times (SCRUM-256). `MODEL_METADATA` gives the cycle boundary, which is when a
# run starts, not when Open-Meteo finishes publishing it (measured 3 to 8 hours later). Each model's
# `meta.json` is the only place the publication time is exposed. Only models with one upstream run
# are listed: `best_match` and the seamless blends are composites with no file, and GEM's metadata
# has been frozen since 2026-05-26 even though its forecast still updates, so those keep the cycle.
# The URL template follows the configured base (SCRUM-264); it is imported at the top of this module.
MODEL_AVAILABILITY_IDS: dict[str, str] = {
    "gfs_seamless": "ncep_gfs025",
    "ecmwf_ifs": "ecmwf_ifs025",
    "ecmwf_aifs025_single": "ecmwf_aifs025_single",
    # The global ICON run, deliberately not EU/D2: the refinements publish sooner but cover Europe
    # only, so the global run is the clock that never enables a refresh early elsewhere.
    "icon_seamless": "dwd_icon",
}
if not set(MODEL_AVAILABILITY_IDS) <= MODEL_IDS:
    raise ValueError("MODEL_AVAILABILITY_IDS names a model that is not selectable")
MODEL_AVAILABILITY_TIMEOUT_SECONDS = 3.0  # a freshness hint must never delay anything
MODEL_AVAILABILITY_CACHE_SECONDS = 600  # ten minutes, failures included


# The type and the horizon maths are shared with the race planner (SCRUM-692); the table above is
# wind-map's content and populates the catalogue here.
CATALOGUE = ModelCatalogue(
    {
        model: ModelMetadata(
            update_hours=int(meta["update_hours"]),  # type: ignore[call-overload]
            update_cycles_utc=tuple(int(cycle) for cycle in meta["update_cycles_utc"]),  # type: ignore[union-attr]
            horizon_hours=int(meta["horizon_hours"]),  # type: ignore[call-overload]
        )
        for model, meta in MODEL_METADATA.items()
    },
    default_model=DEFAULT_MODEL,
)


def model_metadata(model: str) -> dict[str, object]:
    """Metadata for `model`; unknown ids fall back to the default model's entry."""
    return MODEL_METADATA.get(model, MODEL_METADATA[DEFAULT_MODEL])


def model_horizon_hours(model: str) -> int:
    return CATALOGUE.horizon_hours(model)


def model_horizon_days(model: str) -> int:
    """Whole days needed to cover the model's horizon (Open-Meteo caps a request at 16)."""
    return CATALOGUE.horizon_days(model)
