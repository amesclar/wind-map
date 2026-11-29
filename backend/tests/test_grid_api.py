"""Endpoint tests for `/api/weather/grid`: validation, caching and failure handling (SCRUM-366 split)."""

from datetime import UTC, datetime

import httpx
import pytest

from backend.app.config import GRID_MAX_DIM
from backend.app.services.open_meteo import QuotaExceededError
from factories import grid_item, upstream_error

BBOX = {"min_lat": 47.0, "max_lat": 49.0, "min_lon": -123.0, "max_lon": -121.0}


def grid_params(**overrides) -> dict:
    return {**BBOX, "cols": 2, "rows": 2, **overrides}


# ---------------------------------------------------------------------------
# Integration: GET /api/weather/grid
# ---------------------------------------------------------------------------


def test_grid_endpoint_returns_correct_point_count(client, open_meteo):
    """cols × rows must equal the number of returned points."""
    open_meteo.respond([grid_item(10.0, 180.0)] * 6)

    resp = client.get("/api/weather/grid", params=grid_params(cols=3, rows=2))

    assert resp.status_code == 200
    assert len(resp.json()) == 6  # 3 cols × 2 rows


def test_grid_endpoint_samples_stay_within_half_a_cell_of_the_bbox(client, open_meteo):
    """Samples sit on a lattice anchored at 0, so they land within half a cell of the box (SCRUM-267)."""
    open_meteo.respond([grid_item()] * 4)

    resp = client.get("/api/weather/grid", params=grid_params())

    assert resp.status_code == 200
    data = resp.json()
    lats = sorted({p["latitude"] for p in data})
    lons = sorted({p["longitude"] for p in data})
    assert len(lats) == 2 and len(lons) == 2  # cols × rows still describes the response
    assert lats[1] - lats[0] == pytest.approx(2.0)  # (49 - 47) / (2 - 1): the spacing is unchanged
    assert lons[1] - lons[0] == pytest.approx(2.0)
    assert abs(lats[0] - 47.0) <= 1.0 and abs(lats[-1] - 49.0) <= 1.0  # half a cell of drift
    assert abs(lons[0] + 123.0) <= 1.0 and abs(lons[-1] + 121.0) <= 1.0


def test_grid_endpoint_response_schema(client, open_meteo):
    """Every returned point must contain latitude, longitude, wind_speed_knots, wind_direction_deg."""
    open_meteo.respond([grid_item(14.5, 225.0)] * 4)

    resp = client.get("/api/weather/grid", params=grid_params())

    assert resp.status_code == 200
    for point in resp.json():
        assert "latitude" in point
        assert "longitude" in point
        assert "wind_speed_knots" in point
        assert "wind_direction_deg" in point


def test_grid_endpoint_rejects_inverted_lat(client, open_meteo):
    resp = client.get("/api/weather/grid", params=grid_params(min_lat=49.0, max_lat=47.0))
    assert resp.status_code == 422
    assert open_meteo.call_count == 0


def test_grid_endpoint_rejects_inverted_lon(client, open_meteo):
    resp = client.get("/api/weather/grid", params=grid_params(min_lon=-121.0, max_lon=-123.0))
    assert resp.status_code == 422
    assert open_meteo.call_count == 0


def test_grid_endpoint_rejects_cols_above_max(client, open_meteo):
    resp = client.get("/api/weather/grid", params=grid_params(cols=GRID_MAX_DIM + 1))  # > MAX_COLS
    assert resp.status_code == 422
    assert open_meteo.call_count == 0


def test_grid_endpoint_rejects_rows_above_max(client, open_meteo):
    resp = client.get("/api/weather/grid", params=grid_params(rows=GRID_MAX_DIM + 1))  # > MAX_ROWS
    assert resp.status_code == 422
    assert open_meteo.call_count == 0


def test_grid_endpoint_requires_all_bbox_params(client, open_meteo):
    params = grid_params()
    del params["max_lat"]
    resp = client.get("/api/weather/grid", params=params)
    assert resp.status_code == 422
    assert open_meteo.call_count == 0


def test_grid_endpoint_uses_model_param(client, open_meteo):
    """The model query param must be forwarded to the Open-Meteo request."""
    open_meteo.respond([grid_item()] * 4)

    resp = client.get("/api/weather/grid", params=grid_params(model="gfs_seamless"))

    assert resp.status_code == 200
    assert open_meteo.last_params.get("models") == "gfs_seamless"


def test_grid_endpoint_second_request_served_from_cache(client, open_meteo):
    """A second identical request must not trigger a second HTTP call."""
    open_meteo.respond([grid_item(9.0, 135.0)] * 4)

    r1 = client.get("/api/weather/grid", params=grid_params())
    r2 = client.get("/api/weather/grid", params=grid_params())

    assert open_meteo.call_count == 1  # only one real HTTP request
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r2.json() == r1.json()


# ---------------------------------------------------------------------------
# SCRUM-92 phase 1: specific error handling
# ---------------------------------------------------------------------------


def test_grid_endpoint_quota_exhausted_reports_the_reset_time(client, open_meteo, monkeypatch):
    reset_at = datetime(2026, 11, 24, 0, 0, tzinfo=UTC)

    async def quota(*args, **kwargs):
        raise QuotaExceededError(
            "limit reached",
            reset_at=reset_at,
            request=httpx.Request("GET", "https://api.open-meteo.com/v1/forecast"),
        )

    monkeypatch.setattr("backend.app.routers.grid.get_grid_wind", quota)

    resp = client.get("/api/weather/grid", params=grid_params())

    assert resp.status_code == 503
    detail = resp.json()["detail"]
    assert detail["code"] == "open_meteo_quota_exhausted"
    assert detail["reset_at"] == reset_at.isoformat()
    assert int(resp.headers["retry-after"]) >= 0


def test_grid_endpoint_quota_without_a_reset_time(client, open_meteo, monkeypatch):
    async def quota(*args, **kwargs):
        raise QuotaExceededError("limit reached", reset_at=None)

    monkeypatch.setattr("backend.app.routers.grid.get_grid_wind", quota)

    resp = client.get("/api/weather/grid", params=grid_params())

    assert resp.status_code == 503
    assert resp.json()["detail"] == {
        "code": "open_meteo_quota_exhausted",
        "message": "Open-Meteo request limit reached",
        "reset_at": None,
    }
    assert "retry-after" not in resp.headers


def test_grid_endpoint_upstream_failure_is_502_without_internal_detail(client, open_meteo):
    open_meteo.fail(upstream_error("secret-host.internal"))

    resp = client.get("/api/weather/grid", params=grid_params())

    assert resp.status_code == 502
    assert resp.json()["detail"] == "Failed to fetch grid wind data from Open-Meteo"
    assert "secret-host" not in resp.text
