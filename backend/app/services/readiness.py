"""Per-dependency readiness for the deployed instance (SCRUM-350).

`/api/health` is liveness: it proves the process answers, and it stays cheap enough for a probe.
That is not the same as being able to serve traffic. A failed SQLite restore, an unreadable land
mask or an exhausted Open-Meteo quota all leave the process answering `status: ok` while users see
missing saved locations, wave arrows over land, or a quota warning.

`/api/ready` checks what the app actually depends on and answers 503 when a hard dependency is
missing, so the deploy smoke test and an uptime check can see a broken deploy. Nothing here writes:
the database check takes a write lock and rolls it back.
"""

import logging
from typing import Any

from backend.app import database
from backend.app.config import (
    APP_VERSION,
    LITESTREAM_BUCKET,
    OPEN_METEO_DAILY_CALL_LIMIT,
    OPEN_METEO_USAGE_WARN_FRACTION,
)
from backend.app.services import land_mask, open_meteo_usage

logger = logging.getLogger(__name__)

OK = "ok"
UNAVAILABLE = "unavailable"

# A database the instance cannot write or a land mask that did not load means this instance is
# broken. Mislabelled waves are a real defect too (SCRUM-263), and the mask is a bundled asset, so
# a failure here is a build or deploy problem rather than a degraded upstream.
HARD_CHECKS = ("database", "land_mask")


def _database() -> dict[str, Any]:
    """Read a table and take a write lock without changing a row; a read-only file fails here."""
    try:
        conn = database.get_db_connection()
        try:
            conn.execute("SELECT COUNT(*) AS count FROM locations;").fetchone()
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute("ROLLBACK;")
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001 - any failure means the database is not usable
        logger.warning("Readiness: the database is not usable (%s)", exc)
        return {"status": UNAVAILABLE, "detail": str(exc)}
    return {"status": OK}


def _land_mask() -> dict[str, Any]:
    if land_mask.available():
        return {"status": OK}
    return {"status": UNAVAILABLE, "detail": "the 1 km land mask could not be loaded"}


def _litestream() -> dict[str, Any]:
    """Replication is configured on Cloud Run and off locally, so either answer is healthy."""
    return {"status": "configured" if LITESTREAM_BUCKET else "disabled"}


def _quota() -> dict[str, Any]:
    """Today's spend against the free daily calls, and the newest upstream reading."""
    snapshot = open_meteo_usage.quota_snapshot()
    today = snapshot["today_calls"]
    limit = OPEN_METEO_DAILY_CALL_LIMIT
    if today is None:
        status = "unknown"
    elif limit > 0 and today >= limit * OPEN_METEO_USAGE_WARN_FRACTION:
        status = "low"
    else:
        status = OK
    return {"status": status, **snapshot}


def snapshot() -> dict[str, Any]:
    """The readiness body: the version served, plus one entry per dependency."""
    checks = {
        "database": _database(),
        "land_mask": _land_mask(),
        "litestream": _litestream(),
        "open_meteo_quota": _quota(),
    }
    if any(checks[name]["status"] != OK for name in HARD_CHECKS):
        status = UNAVAILABLE
    elif checks["open_meteo_quota"]["status"] == "low":
        # Still serving: the quota warning replaces the wind layer, and it recovers at the reset.
        status = "degraded"
    else:
        status = OK
    return {"status": status, "version": APP_VERSION, "checks": checks}
