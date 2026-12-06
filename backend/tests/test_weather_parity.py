"""Parity harness for the weather-core extraction (SCRUM-692, phase 0).

Captures what wind-map serves today — the model list, a cold point forecast, the same forecast from
cache, a grid, and the rows both caches write — as golden JSON. The extraction in
`packages/weather-core` must keep every field, precision and message identical, so this test fails on
any difference instead of trusting the refactor's own tests.

Regenerate deliberately, and review the diff as a behaviour change:

    UPDATE_PARITY=1 .venv/bin/python -m pytest backend/tests/test_weather_parity.py
"""

import json
import os
from datetime import UTC, datetime
from pathlib import Path

import pytest

from factories import forecast_payload, grid_item

GOLDEN_DIR = Path(__file__).parent / "fixtures" / "parity"

# Every clock a response body reads is pinned to this instant, so `cached_at` and the model run
# times are part of the snapshot instead of drifting with the wall clock.
FROZEN_NOW = datetime(2026, 12, 1, 12, 30, tzinfo=UTC)
FROZEN_TS = FROZEN_NOW.timestamp()

POINT = {"lat": 48.78, "lon": -121.94}
BBOX = {
    "min_lat": 47.0,
    "max_lat": 49.0,
    "min_lon": -123.0,
    "max_lon": -121.0,
    "cols": 2,
    "rows": 2,
}


class _FrozenDateTime(datetime):
    """`datetime` whose `now()` is FROZEN_NOW; everything else is the real class."""

    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW.astimezone(tz) if tz is not None else FROZEN_NOW.replace(tzinfo=None)


class _FrozenClock:
    """The only piece of `time` the services use."""

    @staticmethod
    def time() -> float:
        return FROZEN_TS


@pytest.fixture
def frozen_clock(monkeypatch):
    from backend.app.services import grid_weather_service, model_info, weather_service

    monkeypatch.setattr(weather_service, "time", _FrozenClock)
    monkeypatch.setattr(grid_weather_service, "time", _FrozenClock)
    monkeypatch.setattr(model_info, "datetime", _FrozenDateTime)


def _golden(name: str, body: object) -> None:
    """Compare `body` with its golden file, or write it when UPDATE_PARITY=1."""
    text = json.dumps(body, indent=2, ensure_ascii=False) + "\n"
    path = GOLDEN_DIR / f"{name}.json"
    if os.getenv("UPDATE_PARITY") == "1":
        GOLDEN_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return
    assert path.exists(), f"{path} is missing; run UPDATE_PARITY=1 pytest {__file__}"
    assert text == path.read_text(encoding="utf-8"), f"parity changed in {path.name}"


def test_model_list_matches_the_golden_snapshot(client, frozen_clock):
    response = client.get("/api/weather/models")

    assert response.status_code == 200
    _golden("models", response.json())


def test_point_forecast_matches_the_golden_snapshot(client, open_meteo, frozen_clock):
    open_meteo.respond(forecast_payload())

    response = client.get("/api/weather/point", params=POINT)

    assert response.status_code == 200
    assert open_meteo.call_count == 1
    _golden("point-forecast", response.json())


def test_cached_point_forecast_matches_the_golden_snapshot(client, open_meteo, frozen_clock):
    open_meteo.respond(forecast_payload())
    client.get("/api/weather/point", params=POINT)

    response = client.get("/api/weather/point", params=POINT)

    assert response.status_code == 200
    assert response.json()["cached"] is True
    assert open_meteo.call_count == 1
    _golden("point-forecast-cached", response.json())


def test_grid_matches_the_golden_snapshot(client, open_meteo, frozen_clock):
    open_meteo.respond([grid_item(12.5, 235.0, 11.0, 19.5)] * 4)

    response = client.get("/api/weather/grid", params=BBOX)

    assert response.status_code == 200
    assert len(response.json()) == 4
    _golden("grid", response.json())


def test_cached_rows_match_the_golden_snapshot(client, open_meteo, frozen_clock):
    """The rows are part of parity: the cache file and its tables must not move either."""
    from backend.app.database import db_connection

    open_meteo.respond_sequence(forecast_payload(), [grid_item(12.5, 235.0, 11.0, 19.5)] * 4)
    client.get("/api/weather/point", params=POINT)
    client.get("/api/weather/grid", params=BBOX)

    with db_connection() as conn:
        point_rows = conn.execute(
            "SELECT lat_key, lon_key, model, timezone, hour, cached_at, expires_at, payload_json "
            "FROM point_weather_cache ORDER BY lat_key, lon_key;"
        ).fetchall()
        grid_rows = conn.execute(
            "SELECT lat_key, lon_key, model, hour, cached_at, expires_at, wind_speed_knots, "
            "wind_gust_knots, wind_direction_deg, temperature_f "
            "FROM grid_weather_cache ORDER BY lat_key, lon_key, hour;"
        ).fetchall()

    assert point_rows and grid_rows
    _golden(
        "cached-rows",
        {
            "point_weather_cache": [
                {**dict(row), "payload_json": json.loads(row["payload_json"])} for row in point_rows
            ],
            "grid_weather_cache": [dict(row) for row in grid_rows],
        },
    )
