"""Unit conversions and cache-key rounding shared by the weather services (SCRUM-92).

The conversion maths is in `weather_core.vectors.units` (SCRUM-692); the cache-key rounding is
wind-map's own, because the precision is a property of this app's cache tables.
"""

from backend.app.config import COORD_CACHE_PRECISION
from weather_core.vectors.units import (  # noqa: F401 - re-exported
    CARDINALS,
    KNOTS_TO_KMH,
    KNOTS_TO_MPH,
    KNOTS_TO_MS,
    c_to_f,
    deg_to_cardinal,
    knots_to_units,
)


def as_optional_float(value: float | None) -> float | None:
    """Keep a missing value missing, where 0 would be a lie (an unknown gust is not calm)."""
    return None if value is None else float(value)


def coord_key(lat: float, lon: float) -> tuple[float, float]:
    """Cache key for a coordinate: rounded to COORD_CACHE_PRECISION decimals."""
    return (round(lat, COORD_CACHE_PRECISION), round(lon, COORD_CACHE_PRECISION))
