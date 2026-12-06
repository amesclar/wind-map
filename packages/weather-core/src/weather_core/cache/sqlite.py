"""A schema-parameterised SQLite payload cache (SCRUM-92, shared since SCRUM-692).

An application keeps its own database file, connection and tables. It names the table, the key
columns and the payload column here, so its rows stay exactly what they were: wind-map's
`weather_cache` and `point_weather_cache` are two `TableSpec`s, not two SQL copies.
"""

import json
import sqlite3
from collections.abc import Callable, Mapping
from contextlib import AbstractContextManager
from typing import Any

from weather_core.cache.protocol import CachedForecast

ConnectionFactory = Callable[[], AbstractContextManager[sqlite3.Connection]]


class TableSpec:
    """The table and columns one payload cache writes."""

    def __init__(
        self,
        table: str,
        key_columns: tuple[str, ...],
        *,
        payload_column: str = "payload_json",
        cached_at_column: str = "cached_at",
        expires_at_column: str = "expires_at",
        ttl_seconds: float = 1800.0,
    ):
        if not key_columns:
            raise ValueError("a payload cache needs at least one key column")
        self.table = table
        self.key_columns = key_columns
        self.payload_column = payload_column
        self.cached_at_column = cached_at_column
        self.expires_at_column = expires_at_column
        self.ttl_seconds = float(ttl_seconds)


class SqlitePayloadCache:
    """`get`/`put` over one row identified by `spec.key_columns` and the given key values."""

    def __init__(self, connection: ConnectionFactory, spec: TableSpec, keys: Mapping[str, Any]):
        missing = [column for column in spec.key_columns if column not in keys]
        if missing:
            raise ValueError(f"missing cache keys: {', '.join(missing)}")
        self._connection = connection
        self._spec = spec
        # In the spec's order, so the SQL and its bound values always agree.
        self._values = tuple(keys[column] for column in spec.key_columns)

    def _row(self) -> tuple[Any, ...] | None:
        spec = self._spec
        where = " AND ".join(f"{column} = ?" for column in spec.key_columns)
        sql = (
            f"SELECT {spec.payload_column}, {spec.cached_at_column}, {spec.expires_at_column} "  # noqa: S608
            f"FROM {spec.table} WHERE {where};"
        )
        with self._connection() as conn:
            return conn.execute(sql, self._values).fetchone()

    def get(self, now: float) -> CachedForecast | None:
        row = self._row()
        if row is None or row[2] <= now:
            return None
        return CachedForecast(payload=json.loads(row[0]), cached_at=row[1])

    def put(self, payload: dict[str, Any], now: float) -> None:
        spec = self._spec
        columns = (*spec.key_columns, spec.cached_at_column, spec.expires_at_column, spec.payload_column)
        placeholders = ", ".join("?" for _ in columns)
        updates = ", ".join(
            f"{column}=excluded.{column}"
            for column in (spec.cached_at_column, spec.expires_at_column, spec.payload_column)
        )
        conflict = ", ".join(spec.key_columns)
        # Table and columns come from the module-level spec, never a request.
        sql = (
            f"INSERT INTO {spec.table} ({', '.join(columns)}) VALUES ({placeholders}) "  # noqa: S608
            f"ON CONFLICT({conflict}) DO UPDATE SET {updates};"
        )
        values = (*self._values, now, now + spec.ttl_seconds, json.dumps(payload))
        with self._connection() as conn:
            conn.execute(sql, values)
