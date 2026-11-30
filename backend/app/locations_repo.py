"""Data access for saved locations (SCRUM-92, read-only since SCRUM-384).

Routers use these instead of raw SQL. There is no insert here any more: the rows are seeded at
startup (or inserted directly), because the app has no write path since SCRUM-344 and SCRUM-345.
"""

import sqlite3

from backend.app.database import db_connection
from backend.app.models import LocationResponse

_COLUMNS = "id, name, latitude, longitude, admin1, country, is_default, created_at"


def _to_location(row: sqlite3.Row) -> LocationResponse:
    return LocationResponse(
        id=row["id"],
        name=row["name"],
        latitude=row["latitude"],
        longitude=row["longitude"],
        admin1=row["admin1"],
        country=row["country"],
        is_default=bool(row["is_default"]),
        created_at=str(row["created_at"]) if row["created_at"] else None,
    )


def list_locations() -> list[LocationResponse]:
    """Default location first, then in creation order."""
    with db_connection() as conn:
        rows = conn.execute(f"SELECT {_COLUMNS} FROM locations ORDER BY is_default DESC, id ASC;").fetchall()
    return [_to_location(r) for r in rows]


def get_location(location_id: int) -> LocationResponse | None:
    with db_connection() as conn:
        row = conn.execute(f"SELECT {_COLUMNS} FROM locations WHERE id = ?;", (location_id,)).fetchone()
    return _to_location(row) if row else None
