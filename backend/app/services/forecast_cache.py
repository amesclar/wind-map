"""Forecast caches (SCRUM-92), now built on weather-core's cache layer (SCRUM-692).

One small class per cache table, both with get/put, so the forecast service has no table-specific
branching. The protocol, the staleness rule and the SQLite implementation are shared; wind-map
supplies the file, the tables and the columns, so the rows are exactly what they were.

Keys include the timezone: hourly times are returned in the requested timezone, so a forecast
cached for one timezone must not be served for another.
"""

from dataclasses import dataclass
from typing import Any

from backend.app.config import CACHE_TTL_SECONDS
from backend.app.database import db_connection
from backend.app.units import coord_key
from weather_core.cache.protocol import CachedForecast, ForecastCache, is_stale  # noqa: F401 - re-exported
from weather_core.cache.sqlite import SqlitePayloadCache, TableSpec

# wind-map's own tables and columns: the package writes them, it does not define them.
_WEATHER_SPEC = TableSpec(
    "weather_cache",
    ("location_id", "model", "timezone", "hour"),
    ttl_seconds=CACHE_TTL_SECONDS,
)
_POINT_SPEC = TableSpec(
    "point_weather_cache",
    ("lat_key", "lon_key", "model", "timezone", "hour"),
    ttl_seconds=CACHE_TTL_SECONDS,
)


@dataclass(frozen=True)
class SavedLocationCache:
    """weather_cache, keyed by (location_id, model, timezone, hour)."""

    location_id: int
    model: str
    timezone: str
    hour: str = "current"

    def _cache(self) -> SqlitePayloadCache:
        return SqlitePayloadCache(
            db_connection,
            _WEATHER_SPEC,
            {
                "location_id": self.location_id,
                "model": self.model,
                "timezone": self.timezone,
                "hour": self.hour,
            },
        )

    def get(self, now: float) -> CachedForecast | None:
        return self._cache().get(now)

    def put(self, payload: dict[str, Any], now: float) -> None:
        self._cache().put(payload, now)


@dataclass(frozen=True)
class NwsGridCache:
    """nws_grid_cache, keyed by rounded coordinates (SCRUM-106).

    The grid a coordinate maps to does not move, so rows carry no expiry: a point is looked up
    through `/points` once, then every forecast request for it skips that call. This mapping is
    wind-map's own long-lived data, not a forecast payload, so it stays here.
    """

    latitude: float
    longitude: float

    @property
    def key(self) -> tuple[float, float]:
        return coord_key(self.latitude, self.longitude)

    def get(self) -> tuple[str, int, int] | None:
        with db_connection() as conn:
            row = conn.execute(
                "SELECT office, grid_x, grid_y FROM nws_grid_cache WHERE lat_key = ? AND lon_key = ?;",
                self.key,
            ).fetchone()
        return None if row is None else (row["office"], int(row["grid_x"]), int(row["grid_y"]))

    def put(self, grid: tuple[str, int, int], now: float) -> None:
        office, grid_x, grid_y = grid
        with db_connection() as conn:
            conn.execute(
                """
                INSERT INTO nws_grid_cache (lat_key, lon_key, office, grid_x, grid_y, cached_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(lat_key, lon_key) DO UPDATE SET
                    office=excluded.office,
                    grid_x=excluded.grid_x,
                    grid_y=excluded.grid_y,
                    cached_at=excluded.cached_at;
                """,
                (*self.key, office, grid_x, grid_y, now),
            )


@dataclass(frozen=True)
class PointCache:
    """point_weather_cache, keyed by (rounded lat, rounded lon, model, timezone, hour)."""

    latitude: float
    longitude: float
    model: str
    timezone: str
    hour: str = "current"

    @property
    def key(self) -> tuple:
        return (*coord_key(self.latitude, self.longitude), self.model, self.timezone, self.hour)

    def _cache(self) -> SqlitePayloadCache:
        lat_key, lon_key, *_ = self.key
        return SqlitePayloadCache(
            db_connection,
            _POINT_SPEC,
            {
                "lat_key": lat_key,
                "lon_key": lon_key,
                "model": self.model,
                "timezone": self.timezone,
                "hour": self.hour,
            },
        )

    def get(self, now: float) -> CachedForecast | None:
        return self._cache().get(now)

    def put(self, payload: dict[str, Any], now: float) -> None:
        self._cache().put(payload, now)
