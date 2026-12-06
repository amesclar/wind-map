"""The cache protocol, its memory implementation and the schema-parameterised SQLite one."""

import sqlite3
from contextlib import contextmanager

import pytest

from weather_core.cache.memory import MemoryCache
from weather_core.cache.protocol import CachedForecast, is_stale
from weather_core.cache.sqlite import SqlitePayloadCache, TableSpec

SPEC = TableSpec(
    "point_weather_cache",
    ("lat_key", "lon_key", "model", "timezone", "hour"),
    ttl_seconds=1800.0,
)
KEYS = {"lat_key": 48.29, "lon_key": -122.61, "model": "best_match", "timezone": "UTC", "hour": "current"}


def test_staleness_only_judges_a_row_against_a_known_run():
    assert is_stale(100.0, 200.0) is True
    assert is_stale(200.0, 200.0) is False
    assert is_stale(100.0, None) is False


def test_the_memory_cache_expires_and_copies():
    cache = MemoryCache(ttl_seconds=10.0)
    payload = {"a": 1}
    cache.put(payload, now=100.0)
    payload["a"] = 2

    hit = cache.get(now=105.0)
    assert isinstance(hit, CachedForecast)
    assert hit.payload == {"a": 1}
    assert hit.cached_at == 100.0
    assert cache.get(now=110.0) is None

    cache.clear()
    assert cache.get(now=101.0) is None


@contextmanager
def connection_factory(path):
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


@pytest.fixture
def table(tmp_path):
    path = tmp_path / "cache.db"
    with sqlite3.connect(path) as conn:
        conn.execute(
            """
            CREATE TABLE point_weather_cache (
                lat_key REAL NOT NULL, lon_key REAL NOT NULL, model TEXT NOT NULL,
                timezone TEXT NOT NULL, hour TEXT NOT NULL,
                cached_at REAL NOT NULL, expires_at REAL NOT NULL, payload_json TEXT NOT NULL,
                PRIMARY KEY (lat_key, lon_key, model, timezone, hour)
            );
            """
        )
    return path


def test_the_sqlite_cache_reads_writes_and_expires(table):
    cache = SqlitePayloadCache(lambda: connection_factory(table), SPEC, KEYS)
    assert cache.get(now=100.0) is None

    cache.put({"current": {"wind": 9.5}}, now=100.0)
    hit = cache.get(now=1100.0)
    assert hit is not None
    assert hit.payload == {"current": {"wind": 9.5}}
    assert hit.cached_at == 100.0
    assert cache.get(now=1900.0) is None


def test_a_second_write_updates_the_same_row(table):
    cache = SqlitePayloadCache(lambda: connection_factory(table), SPEC, KEYS)
    cache.put({"v": 1}, now=100.0)
    cache.put({"v": 2}, now=200.0)

    assert cache.get(now=300.0).payload == {"v": 2}  # type: ignore[union-attr]
    with sqlite3.connect(table) as conn:
        assert conn.execute("SELECT COUNT(*) FROM point_weather_cache;").fetchone()[0] == 1


def test_missing_keys_are_refused():
    with pytest.raises(ValueError, match="missing cache keys"):
        SqlitePayloadCache(lambda: connection_factory("x"), SPEC, {"lat_key": 1})
    with pytest.raises(ValueError, match="at least one key column"):
        TableSpec("t", ())
