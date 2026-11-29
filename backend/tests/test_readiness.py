"""SCRUM-350: /api/ready proves the instance can serve, not merely that the process answers."""

import time

from backend.app import database
from backend.app.main import app
from backend.app.services import land_mask, open_meteo_usage, readiness


def _record_calls(calls: float, remaining: float | None = 9_000.0) -> None:
    """Store one charged call as the usage log would after an upstream response."""
    row = open_meteo_usage.UsageRow(
        at=time.time(),
        endpoint="forecast",
        status=200,
        cost=calls,
        quota_limit=10_000.0,
        remaining=remaining,
        window_s=86_400,
        reset_at=None,
    )
    with database.db_connection() as conn:
        conn.execute(open_meteo_usage.INSERT_SQL, row.as_sql())


def test_ready_reports_every_dependency(client):
    response = client.get("/api/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"] == app.version
    assert set(body["checks"]) == {"database", "land_mask", "litestream", "open_meteo_quota"}
    assert body["checks"]["database"] == {"status": "ok"}
    assert body["checks"]["land_mask"] == {"status": "ok"}


def test_ready_keeps_liveness_separate(client):
    """`/api/health` stays the cheap answer; it must not grow the dependency checks."""
    assert client.get("/api/health").json() == {"status": "ok", "version": app.version}


def test_ready_answers_503_when_the_database_is_unusable(client, monkeypatch, tmp_path):
    # A directory cannot be opened as a database, which is a broken DATABASE_PATH for any user.
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path)

    response = client.get("/api/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "unavailable"
    assert body["checks"]["database"]["status"] == "unavailable"
    assert body["checks"]["land_mask"]["status"] == "ok"


def test_ready_answers_503_when_the_land_mask_did_not_load(client, monkeypatch, tmp_path):
    monkeypatch.setattr(land_mask, "MASK_PATH", tmp_path / "missing.bin.z")
    land_mask.reset_cache()
    try:
        response = client.get("/api/ready")
    finally:
        land_mask.reset_cache()

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "unavailable"
    assert body["checks"]["land_mask"]["status"] == "unavailable"


def test_ready_reports_whether_the_replica_is_configured(client, monkeypatch):
    monkeypatch.setattr(readiness, "LITESTREAM_BUCKET", "")
    assert client.get("/api/ready").json()["checks"]["litestream"]["status"] == "disabled"

    monkeypatch.setattr(readiness, "LITESTREAM_BUCKET", "wind-map-litestream-wind-app-515017")
    assert client.get("/api/ready").json()["checks"]["litestream"]["status"] == "configured"


def test_ready_reports_todays_quota_spend(client):
    _record_calls(12.0, remaining=8_400.0)

    quota = client.get("/api/ready").json()["checks"]["open_meteo_quota"]

    assert quota["status"] == "ok"
    assert quota["today_calls"] == 12.0
    assert quota["remaining"] == 8_400.0
    assert quota["quota_limit"] == 10_000.0
    assert quota["read_at"] is not None


def test_ready_degrades_but_stays_up_when_the_quota_is_low(client, monkeypatch):
    monkeypatch.setattr(readiness, "OPEN_METEO_DAILY_CALL_LIMIT", 10)
    monkeypatch.setattr(readiness, "OPEN_METEO_USAGE_WARN_FRACTION", 0.5)
    _record_calls(6.0)

    response = client.get("/api/ready")

    assert response.status_code == 200
    assert response.json()["status"] == "degraded"
    assert response.json()["checks"]["open_meteo_quota"]["status"] == "low"


def test_ready_reports_an_empty_quota_on_a_fresh_instance(client):
    """A fresh instance has spent nothing yet; that is healthy, not degraded."""
    body = client.get("/api/ready").json()

    assert body["status"] == "ok"
    assert body["checks"]["open_meteo_quota"]["today_calls"] == 0.0
