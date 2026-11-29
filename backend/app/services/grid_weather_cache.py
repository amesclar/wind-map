"""Grid wind cache: the SQLite side of `grid_weather_service` (SCRUM-367).

Separated the way `forecast_cache.py` is separated from the point forecast: this module owns
the rows and their expiry, and the service owns the Open-Meteo calls, the chunking and the
caller's row-major order. One statement per request and one transaction per stored day are
this module's reason to exist, so they stay together here.
"""

from backend.app.config import CACHE_TTL_SECONDS
from backend.app.database import db_connection
from backend.app.models import GridWindPoint
from backend.app.units import coord_key


def read_cached_points(
    points: list[tuple[float, float]],
    model: str,
    hour: str,
    now: float,
    min_cached_at: float | None = None,
) -> tuple[list[GridWindPoint], list[tuple[float, float]]]:
    """Split points into cached results and coordinates that still need fetching.

    `min_cached_at` (SCRUM-113) also rejects rows older than a refresh's run clock, which is how
    one click refetches only the points the newest run obsoleted.

    One statement per request (SCRUM-174) instead of one per point: a full view used to
    run up to 900 SELECTs, which measured 5-6 ms per lookup. The rounded latitudes bound the
    scan, and the dict lookup keeps the caller's point order (and drops rows outside the box).
    """
    if not points:
        return [], []
    keys = {coord_key(lat, lon) for lat, lon in points}
    lat_keys = sorted({lat_key for lat_key, _ in keys})
    placeholders = ",".join("?" for _ in lat_keys)
    floor = "" if min_cached_at is None else " AND cached_at>=?"
    floor_values = () if min_cached_at is None else (min_cached_at,)
    with db_connection() as conn:
        rows = conn.execute(
            "SELECT lat_key, lon_key, wind_speed_knots, wind_gust_knots, wind_direction_deg, "  # noqa: S608
            "temperature_f "
            "FROM grid_weather_cache "
            "WHERE model=? AND hour=? AND expires_at>? AND temperature_f IS NOT NULL "
            f"AND lat_key IN ({placeholders}){floor}",  # only generated placeholders, every value is bound
            (model, hour, now, *lat_keys, *floor_values),
        ).fetchall()
    cached = {(row["lat_key"], row["lon_key"]): row for row in rows}

    results: list[GridWindPoint] = []
    missing: list[tuple[float, float]] = []  # original coords for missing cache entries
    for lat, lon in points:
        row = cached.get(coord_key(lat, lon))
        if row is None:
            missing.append((lat, lon))
            continue
        results.append(
            GridWindPoint(
                latitude=lat,
                longitude=lon,
                wind_speed_knots=row["wind_speed_knots"],
                wind_gust_knots=row["wind_gust_knots"],
                wind_direction_deg=row["wind_direction_deg"],
                temperature_f=row["temperature_f"],
                time=None if hour == "current" else hour,
            )
        )
    return results, missing


def store_series(series: dict[str, list[GridWindPoint]], model: str, now: float) -> None:
    """Write every hour of one fetched day in a single transaction (SCRUM-274).

    A forecast-hour request used to call the store once per hour, so one grid request paid 24
    connect/commit/close cycles and each of them could collide with a reader.

    A no-data point is not cached (SCRUM-225): a temporary upstream gap must not be served as calm
    wind for the whole TTL, and `_read_cached_points` only reads rows with a value.
    """
    rows = [
        (
            *coord_key(p.latitude, p.longitude),
            model,
            hour,
            now,
            now + CACHE_TTL_SECONDS,
            p.wind_speed_knots,
            p.wind_gust_knots,
            p.wind_direction_deg,
            p.temperature_f,
        )
        for hour, hour_points in series.items()
        for p in hour_points
        if p.wind_speed_knots is not None and p.temperature_f is not None
    ]
    if not rows:
        return
    with db_connection() as conn:
        conn.executemany(
            """
            INSERT INTO grid_weather_cache
                (lat_key, lon_key, model, hour, cached_at, expires_at,
                 wind_speed_knots, wind_gust_knots, wind_direction_deg, temperature_f)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(lat_key, lon_key, model, hour) DO UPDATE SET
                cached_at=excluded.cached_at,
                expires_at=excluded.expires_at,
                wind_speed_knots=excluded.wind_speed_knots,
                wind_gust_knots=excluded.wind_gust_knots,
                wind_direction_deg=excluded.wind_direction_deg,
                temperature_f=excluded.temperature_f
            """,
            rows,
        )
