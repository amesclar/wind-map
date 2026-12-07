"""Marine response parsing and policy, shared by wind-map and the race planner (SCRUM-696).

The Marine API answers a list of points, each with a `current` block or an `hourly` block, and it
places a value at the nearest sea cell rather than at the requested coordinate. These helpers turn
that payload into the values both applications cache and draw; the cache itself stays with each
application, because it is the app's database and TTL policy.

`parse_wave_series` is the planner's wave parser, moved here: it reads a whole hourly payload,
skips missing heights and raises only when no hour is usable. It does **not** decide that an
all-zero series means land — that verdict is `wave_series_warning`, a policy the application
attaches to its response, so a genuinely calm cell and a land cell are not the same code path.
"""

import math
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import Any, Protocol

from weather_core.models.marine import CurrentVector, WaveSample, WaveValue

CURRENT_VARIABLES = ("ocean_current_velocity", "ocean_current_direction")
WAVE_VARIABLES = ("wave_height", "wave_direction", "wave_period")
EARTH_RADIUS_KM = 6371.0088

# The 0.25° GFS Wave cell that covers the San Juans is land. It answers 0.0 m for every hour,
# which is the model saying it has no sea point there — printing that as a flat sea would be a
# claim nobody made (SCRUM-696).
WAVE_LAND_WARNING = (
    "the 0.25° wave model reports 0 m at every hour here — that is a land cell with no sea point, not calm water"
)


class CellValue(Protocol):
    """A parsed value that carries the model cell it belongs to (SCRUM-238)."""

    latitude: float
    longitude: float


def cell(item: Mapping[str, Any], fallback: tuple[float, float]) -> tuple[float, float]:
    """The model cell Open-Meteo answered with; the request is the fallback if it omits it."""
    latitude = item.get("latitude")
    longitude = item.get("longitude")
    if latitude is None or longitude is None:
        return fallback
    return (float(latitude), float(longitude))


def current_value(current: Mapping[str, Any], cell: tuple[float, float]) -> CurrentVector | None:
    """One live current from a `current` block, or None when the API has no value."""
    velocity = current.get("ocean_current_velocity")
    direction = current.get("ocean_current_direction")
    if velocity is None or direction is None:
        return None
    return CurrentVector(
        latitude=cell[0],
        longitude=cell[1],
        velocity_knots=float(velocity),
        direction_deg=float(direction),
    )


def current_hour_value(hourly: Mapping[str, Any], index: int, cell: tuple[float, float]) -> CurrentVector | None:
    """One current at `index` of an `hourly` block, or None when that hour has no value."""
    velocity = hourly.get("ocean_current_velocity") or []
    direction = hourly.get("ocean_current_direction") or []
    return current_value(
        {
            "ocean_current_velocity": velocity[index] if index < len(velocity) else None,
            "ocean_current_direction": direction[index] if index < len(direction) else None,
        },
        cell,
    )


def wave_value(current: Mapping[str, Any], cell: tuple[float, float]) -> WaveValue | None:
    """One live wave from a `current` block, or None when the API has no value."""
    height = current.get("wave_height")
    direction = current.get("wave_direction")
    period = current.get("wave_period")
    return wave_from(height, direction, period, cell)


def wave_hour_value(hourly: Mapping[str, Any], index: int, cell: tuple[float, float]) -> WaveValue | None:
    """One wave at `index` of an `hourly` block, or None when that hour has no value."""
    heights = hourly.get("wave_height") or []
    directions = hourly.get("wave_direction") or []
    periods = hourly.get("wave_period") or []
    return wave_from(
        heights[index] if index < len(heights) else None,
        directions[index] if index < len(directions) else None,
        periods[index] if index < len(periods) else None,
        cell,
    )


def wave_from(height: object, direction: object, period: object, cell: tuple[float, float]) -> WaveValue | None:
    """A wave value at its model cell, or None when any of the three values is missing."""
    if height is None or direction is None or period is None:
        return None
    return WaveValue(
        latitude=cell[0],
        longitude=cell[1],
        height_m=float(height),  # type: ignore[arg-type]
        direction_deg=float(direction),  # type: ignore[arg-type]
        period_s=float(period),  # type: ignore[arg-type]
    )


def parse_wave_series(payload: Mapping[str, Any]) -> tuple[WaveSample, ...]:
    """Read the marine model's hourly waves, without deciding what an all-zero series means.

    A missing height is skipped; an empty payload raises ValueError. The all-zero land verdict is
    `wave_series_warning`, applied by the caller as policy (SCRUM-696).
    """
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    heights = hourly.get("wave_height") or []
    periods = hourly.get("wave_period") or []
    directions = hourly.get("wave_direction") or []
    samples: list[WaveSample] = []
    for index, stamp in enumerate(times):
        height = heights[index] if index < len(heights) else None
        if height is None:
            continue
        period = periods[index] if index < len(periods) else None
        direction = directions[index] if index < len(directions) else None
        samples.append(
            WaveSample(
                time=_utc(str(stamp)),
                height_m=round(float(height), 2),  # type: ignore[arg-type]
                period_s=None if period is None else round(float(period), 1),  # type: ignore[arg-type]
                direction_deg=None if direction is None else round(float(direction) % 360.0, 1),  # type: ignore[arg-type]
            )
        )
    if not samples:
        raise ValueError("the wave response has no usable hours")
    return tuple(samples)


def wave_series_warning(samples: Sequence[WaveSample]) -> str | None:
    """The land-cell warning when every hour is exactly 0 m, else None.

    A calm sea has some hour above zero, or none at all; a flat zero series is the model saying it
    has no sea point. Keeping the verdict out of the parser is the behavioural change SCRUM-696
    asks for.
    """
    if samples and all(sample.height_m == 0 for sample in samples):
        return WAVE_LAND_WARNING
    return None


def _utc(text: str) -> datetime:
    """Read a provider timestamp as UTC; both services are asked for GMT."""
    try:
        return datetime.fromisoformat(text.replace(" ", "T")).replace(tzinfo=UTC)
    except ValueError as error:
        raise ValueError(f"{text} is not a timestamp") from error


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometres (haversine)."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def drop_snapped[V: CellValue](
    values: Sequence[V | None],
    points: Sequence[tuple[float, float]],
    tolerance_km: float,
) -> list[V | None]:
    """Null values whose cell is farther than `tolerance_km` from the requested point.

    The wave models answer an inland request with their nearest sea cell. Half the grid spacing
    (or the fixed point tolerance) is the line between "a coastal node answered by the cell that
    covers it" and "an inland node borrowing water from somewhere else".
    """
    result: list[V | None] = []
    for value, (lat, lon) in zip(values, points, strict=True):
        if value is None or distance_km(lat, lon, value.latitude, value.longitude) <= tolerance_km:
            result.append(value)
        else:
            result.append(None)
    return result


def drop_land[V: CellValue](values: Sequence[V | None], is_land: Callable[[float, float], bool]) -> list[V | None]:
    """Null values whose model cell is land.

    The cell is where the glyph is drawn, and the marine models' mask is coarse enough to put one
    on a narrow island (Whidbey, in the spike). The caller supplies its 1 km land test.
    """
    return [None if value is not None and is_land(value.latitude, value.longitude) else value for value in values]
