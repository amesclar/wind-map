"""Tide service (SCRUM-195): sea level at one point with the nearest high and low.

Values come from Open-Meteo's Marine API (`sea_level_height_msl`, MeteoFrance SMOC): hourly,
about 8 km, 10 days, updated once a day. The value is sea level *including tides* referred to
global mean sea level, not a chart datum, and Open-Meteo calls it unsuitable for navigation, so
responses name the datum and the pop-up repeats the caveat.

A pop-up needs the selected hour plus the nearest high and low around it, so the previous,
selected and following UTC day are read and every hour of that window is cached. Only the days
that are actually missing are fetched (SCRUM-286), and a cold point still costs one request
because its three missing days form one contiguous range. Extremes
are found by neighbour comparison (which also says high or low unambiguously) and refined with a
three-point parabola, which turns hourly samples into a time to the minute and a peak height.
"""

import logging
import time
from datetime import UTC, datetime, timedelta

import httpx

from backend.app.config import (
    CACHE_TTL_SECONDS,
    LAND_ELEVATION_THRESHOLD_M,
    OPEN_METEO_ELEVATION_TIMEOUT_SECONDS,
    OPEN_METEO_ELEVATION_URL,
    OPEN_METEO_MARINE_TIMEOUT_SECONDS,
    OPEN_METEO_MARINE_URL,
)
from backend.app.database import db_connection
from backend.app.models import TideExtreme, TidePointResponse, TideSample
from backend.app.services import open_meteo
from backend.app.services.model_info import floor_hour
from backend.app.services.time_window import hour_key
from backend.app.units import coord_key
from weather_core.models.marine import TideHeight
from weather_core.providers.tides import (
    MSL_DATUM,
    parse_stamp,
    stamp,
    window_hours,
)
from weather_core.providers.tides import (
    derive_extremes as _derive_extremes,
)

logger = logging.getLogger(__name__)

TIDE_VARIABLE = "sea_level_height_msl"
# The provider reports above mean sea level, named once in the package (SCRUM-696).
DATUM = MSL_DATUM

# The series type, the three-day window and the refined extremes are shared (SCRUM-696); this
# module keeps the Marine fetch, the point cache and the land check.
Height = TideHeight


async def _on_land(lat: float, lon: float) -> bool:
    """True when the point itself sits above sea level (SCRUM-317).

    The Marine model snaps a shore request to its nearest sea cell — 48.24, -122.74 comes back as
    a cell about 4 km offshore — so a terrestrial point would otherwise inherit that cell's
    tide. Elevation is the same land test the currents use (SCRUM-238). A failed lookup is not a
    verdict: the tide is kept, because hiding real water is worse than a rare value on land.
    """
    try:
        data = await open_meteo.get_json(
            OPEN_METEO_ELEVATION_URL,
            {"latitude": lat, "longitude": lon},
            timeout=OPEN_METEO_ELEVATION_TIMEOUT_SECONDS,
            label="tide",
        )
    except httpx.HTTPError as exc:
        logger.warning("Elevation lookup failed; keeping the tide: %s", exc)
        return False
    values = data.get("elevation") if isinstance(data, dict) else None
    elevation = values[0] if isinstance(values, list) and values else values
    if not isinstance(elevation, (int, float)):
        logger.warning("Elevation lookup returned an unexpected payload; keeping the tide")
        return False
    return float(elevation) > LAND_ELEVATION_THRESHOLD_M


async def get_point_tide(lat: float, lon: float, at: datetime | None = None) -> TidePointResponse:
    """Sea level around `at` (or now) with the nearest high and low on either side."""
    moment = (at or floor_hour(datetime.now(UTC))).astimezone(UTC)
    hours = window_hours(moment)
    cached = _read_window(lat, lon, hours)
    missing = [hour for hour in hours if hour not in cached]
    if missing:
        if await _on_land(lat, lon):
            # The empty rows a null height already means double as the cached land verdict, so the
            # point costs one elevation lookup per TTL and never a marine request.
            _store(lat, lon, dict.fromkeys(missing), time.time())
        else:
            cached = {**cached, **await _fetch_missing(lat, lon, missing)}

    samples = [Height(parse_stamp(hour), height) for hour in hours if (height := cached.get(hour)) is not None]
    last, following, after = derive_extremes(samples, moment)
    return TidePointResponse(
        latitude=lat,
        longitude=lon,
        datum=DATUM,
        unit="m",
        hour=hour_key(moment),
        points=[TideSample(time=stamp(sample.moment), height_m=round(sample.height_m, 3)) for sample in samples],
        last_extreme=last,
        next_extreme=following,
        next_extreme_after=after,
    )


def derive_extremes(
    samples: list[Height], moment: datetime
) -> tuple[TideExtreme | None, TideExtreme | None, TideExtreme | None]:
    """Nearest high/low at or before `moment`, and the first two after it (SCRUM-696).

    The rule and its parabolic refinement live in weather-core; this adapter names wind-map's
    datum and turns the shared extremes into the response models.
    """
    last, following, after = _derive_extremes(samples, moment, DATUM)
    return (_response(last), _response(following), _response(after))


def _response(extreme: TideExtreme | None) -> TideExtreme | None:
    """The shared extreme as this app's response model; the series datum is on the response."""
    if extreme is None:
        return None
    return TideExtreme(type="high" if extreme.type == "high" else "low", time=extreme.time, height_m=extreme.height_m)


def _read_window(lat: float, lon: float, hours: list[str]) -> dict[str, float | None]:
    """Cached heights for the window; a NULL row means "checked, no water here"."""
    lat_key, lon_key = coord_key(lat, lon)
    placeholders = ",".join("?" for _ in hours)
    with db_connection() as conn:
        rows = conn.execute(
            f"SELECT hour, height_m FROM tide_point_cache "  # noqa: S608
            f"WHERE lat_key=? AND lon_key=? AND hour IN ({placeholders}) AND expires_at>?",
            (lat_key, lon_key, *hours, time.time()),
        ).fetchall()
    return {row["hour"]: row["height_m"] for row in rows}


def _store(lat: float, lon: float, values: dict[str, float | None], now: float) -> None:
    """Write every hour of the fetched window, empty rows included (inland is not refetched)."""
    lat_key, lon_key = coord_key(lat, lon)
    rows = [(lat_key, lon_key, hour, now, now + CACHE_TTL_SECONDS, height) for hour, height in values.items()]
    with db_connection() as conn:
        conn.executemany(
            """
            INSERT INTO tide_point_cache (lat_key, lon_key, hour, cached_at, expires_at, height_m)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(lat_key, lon_key, hour) DO UPDATE SET
                cached_at=excluded.cached_at,
                expires_at=excluded.expires_at,
                height_m=excluded.height_m
            """,
            rows,
        )


def _missing_ranges(missing: list[str]) -> list[tuple[datetime, datetime]]:
    """The UTC days that own the missing hours, grouped into contiguous ranges.

    Grouping keeps a cold point at one request: its three missing days are one range (SCRUM-286).
    """
    days = sorted({parse_stamp(hour).replace(hour=0, minute=0) for hour in missing})
    ranges: list[tuple[datetime, datetime]] = []
    for day in days:
        if ranges and ranges[-1][1] + timedelta(days=1) == day:
            ranges[-1] = (ranges[-1][0], day)
        else:
            ranges.append((day, day))
    return ranges


async def _fetch_missing(lat: float, lon: float, missing: list[str]) -> dict[str, float | None]:
    """Fetch and cache only the days that have missing hours, not the whole window.

    One expired row used to re-request all three days and rewrite all 72 rows; the currents and
    waves services already fetch only the UTC days they lack (SCRUM-286).
    """
    values: dict[str, float | None] = {}
    for start, end in _missing_ranges(missing):
        values.update(await _fetch_window(lat, lon, start, end))
    return values


async def _fetch_window(lat: float, lon: float, start: datetime, end: datetime) -> dict[str, float | None]:
    """One marine request for the given UTC days, cached per hour."""
    data = await open_meteo.get_json(
        OPEN_METEO_MARINE_URL,
        {
            "latitude": lat,
            "longitude": lon,
            "hourly": TIDE_VARIABLE,
            "timezone": "UTC",
            "start_date": start.strftime("%Y-%m-%d"),
            "end_date": end.strftime("%Y-%m-%d"),
        },
        timeout=OPEN_METEO_MARINE_TIMEOUT_SECONDS,
        label="tide",
    )
    item = data[0] if isinstance(data, list) else data
    hourly = item.get("hourly") or {}
    times = hourly.get("time") or []
    heights = hourly.get(TIDE_VARIABLE) or []
    if not times:
        raise httpx.HTTPError("Open-Meteo marine response did not include hourly times")

    values = {
        hour_key(parse_stamp(stamp)): (
            None if index >= len(heights) or heights[index] is None else float(heights[index])
        )
        for index, stamp in enumerate(times)
    }
    _store(lat, lon, values, time.time())
    return values
