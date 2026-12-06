"""An in-process cache implementing the same protocol as the SQLite one (SCRUM-692)."""

from typing import Any

from weather_core.cache.protocol import CachedForecast


class MemoryCache:
    """A single cached payload with a TTL: the package's own tests and a single-entry app cache."""

    def __init__(self, ttl_seconds: float = 1800.0):
        self._ttl = float(ttl_seconds)
        self._entry: tuple[dict[str, Any], float, float] | None = None

    def get(self, now: float) -> CachedForecast | None:
        entry = self._entry
        if entry is None:
            return None
        payload, cached_at, expires_at = entry
        if expires_at <= now:
            return None
        return CachedForecast(payload=dict(payload), cached_at=cached_at)

    def put(self, payload: dict[str, Any], now: float) -> None:
        self._entry = (dict(payload), now, now + self._ttl)

    def clear(self) -> None:
        self._entry = None
