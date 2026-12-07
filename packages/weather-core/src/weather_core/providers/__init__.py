"""Provider adapters: Open-Meteo's transport, its response parsers, the marine parsers, tides
and the CO-OPS current predictions.

The 1 km land mask is `weather_core.providers.land`, imported as a module because its calls take
the application's asset path.
"""

from weather_core.providers.currents import COOPS_URL, current_params, parse_currents
from weather_core.providers.marine import (
    CURRENT_VARIABLES,
    WAVE_LAND_WARNING,
    WAVE_VARIABLES,
    current_hour_value,
    current_value,
    distance_km,
    drop_land,
    drop_snapped,
    parse_wave_series,
    wave_hour_value,
    wave_series_warning,
    wave_value,
)
from weather_core.providers.open_meteo import (
    CoverageError,
    QuotaExceededError,
    forecast_params,
    get_json,
    quota_reset_at,
    retry_delay,
)
from weather_core.providers.tides import MLLW_DATUM, MSL_DATUM, derive_extremes, stamp, window_hours

__all__ = [
    "COOPS_URL",
    "CURRENT_VARIABLES",
    "MLLW_DATUM",
    "MSL_DATUM",
    "WAVE_LAND_WARNING",
    "WAVE_VARIABLES",
    "CoverageError",
    "QuotaExceededError",
    "current_hour_value",
    "current_params",
    "current_value",
    "derive_extremes",
    "distance_km",
    "drop_land",
    "drop_snapped",
    "forecast_params",
    "get_json",
    "parse_currents",
    "parse_wave_series",
    "quota_reset_at",
    "retry_delay",
    "stamp",
    "wave_hour_value",
    "wave_series_warning",
    "wave_value",
    "window_hours",
]
