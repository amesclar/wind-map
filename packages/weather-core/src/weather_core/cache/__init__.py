"""Cache protocol, in-memory and SQLite implementations."""

from weather_core.cache.memory import MemoryCache
from weather_core.cache.protocol import CachedForecast, CacheFactory, ForecastCache, is_stale
from weather_core.cache.sqlite import ConnectionFactory, SqlitePayloadCache, TableSpec

__all__ = [
    "CacheFactory",
    "CachedForecast",
    "ConnectionFactory",
    "ForecastCache",
    "MemoryCache",
    "SqlitePayloadCache",
    "TableSpec",
    "is_stale",
]
