"""Cache and batching tests for the wind grid: one query, chunking and panning (SCRUM-366 split)."""

from contextlib import contextmanager
from datetime import UTC, datetime

import pytest

from backend.app.config import GRID_MAX_DIM, GRID_REQUEST_MAX_POINTS
from backend.app.services import grid_weather_cache
from backend.app.services.grid_box import grid_points
from backend.app.services.grid_weather_service import get_grid_wind
from backend.app.units import coord_key as _cache_key
from factories import grid_hourly_item, grid_item, grid_payload, insert_grid_row

BBOX = {"min_lat": 47.0, "max_lat": 49.0, "min_lon": -123.0, "max_lon": -121.0}


def grid_params(**overrides) -> dict:
    return {**BBOX, "cols": 2, "rows": 2, **overrides}


# ---------------------------------------------------------------------------
# SCRUM-174: the cache read is one statement, not one per point
# ---------------------------------------------------------------------------


def test_read_cached_points_issues_one_query_for_a_full_view(monkeypatch):
    """A whole view costs one SELECT and still returns the points in request order."""
    import time
    from contextlib import contextmanager

    from backend.app.database import db_connection
    from backend.app.services import grid_weather_cache as service

    points = [(47.0 + r * 0.01, -122.0 + c * 0.01) for r in range(GRID_MAX_DIM) for c in range(GRID_MAX_DIM)]
    now = time.time()
    with db_connection() as conn:
        conn.executemany(
            "INSERT INTO grid_weather_cache "
            "(lat_key, lon_key, model, hour, cached_at, expires_at, wind_speed_knots, "
            "wind_direction_deg, temperature_f) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);",
            [
                (*_cache_key(lat, lon), "best_match", "current", now, now + 1800, 10.0, 180.0, 50.0)
                for lat, lon in points
            ],
        )

    class CountingConnection:
        def __init__(self, conn):
            self._conn = conn
            self.queries = 0

        def execute(self, *args, **kwargs):
            self.queries += 1
            return self._conn.execute(*args, **kwargs)

        def __getattr__(self, name):
            return getattr(self._conn, name)

    seen: dict[str, CountingConnection] = {}
    real_connection = service.db_connection

    @contextmanager
    def counting_connection():
        with real_connection() as conn:
            proxy = CountingConnection(conn)
            seen["proxy"] = proxy
            yield proxy

    monkeypatch.setattr(service, "db_connection", counting_connection)

    results, missing = service.read_cached_points(points, "best_match", "current", now)

    assert seen["proxy"].queries == 1
    assert missing == []
    assert [(p.latitude, p.longitude) for p in results] == points


# ---------------------------------------------------------------------------
# SCRUM-192: a large view is fetched in chunks Open-Meteo accepts
# ---------------------------------------------------------------------------


def _grid_points(count: int) -> list[tuple[float, float]]:
    """`count` distinct coordinates, in request order."""
    return [(47.0 + i * 0.001, -122.0 + i * 0.001) for i in range(count)]


def _current_items(count: int, speed: float = 9.0) -> list[dict]:
    return [grid_item(speed, 180.0) for _ in range(count)]


@pytest.mark.asyncio
async def test_fetch_current_splits_a_large_view_into_chunks(open_meteo):
    """A view above the limit costs one request per chunk, in the caller's point order."""
    points = _grid_points(GRID_REQUEST_MAX_POINTS + 10)
    open_meteo.respond_sequence(
        grid_payload(*_current_items(GRID_REQUEST_MAX_POINTS, speed=5.0)),
        grid_payload(*_current_items(10, speed=6.0)),
    )

    result = await get_grid_wind(points, "best_match")

    assert open_meteo.call_count == 2
    assert [(p.latitude, p.longitude) for p in result] == points
    assert [len(call["params"]["latitude"].split(",")) for call in open_meteo.calls] == [
        GRID_REQUEST_MAX_POINTS,
        10,
    ]
    assert result[0].wind_speed_knots == 5.0
    assert result[-1].wind_speed_knots == 6.0


@pytest.mark.asyncio
async def test_fetch_hourly_splits_a_large_view_into_chunks(open_meteo):
    """The hourly series of every chunk is merged into the same cache hours."""
    hour = "2026-11-25T12:00"
    points = _grid_points(GRID_REQUEST_MAX_POINTS + 5)
    open_meteo.respond_sequence(
        grid_payload(*[grid_hourly_item(hour, speed=12.0)] * GRID_REQUEST_MAX_POINTS),
        grid_payload(*[grid_hourly_item(hour, speed=13.0)] * 5),
    )

    result = await get_grid_wind(points, "best_match", datetime(2026, 11, 25, 12, tzinfo=UTC))

    assert open_meteo.call_count == 2
    assert len(result) == len(points)
    assert all(p.time == hour for p in result)
    assert {p.wind_speed_knots for p in result} == {12.0, 13.0}


@pytest.mark.asyncio
async def test_fetch_at_the_chunk_limit_stays_one_request(open_meteo):
    """Small views keep the single batched request they had before SCRUM-192."""
    points = _grid_points(GRID_REQUEST_MAX_POINTS)
    open_meteo.respond(grid_payload(*_current_items(GRID_REQUEST_MAX_POINTS)))

    result = await get_grid_wind(points, "best_match")

    assert open_meteo.call_count == 1
    assert len(result) == GRID_REQUEST_MAX_POINTS


def test_grid_endpoint_full_view_is_chunked(client, open_meteo):
    """A full view used to build one ~16 KB URL and fail with 414 → 502."""
    points = GRID_MAX_DIM * GRID_MAX_DIM
    chunks = [min(GRID_REQUEST_MAX_POINTS, points - i) for i in range(0, points, GRID_REQUEST_MAX_POINTS)]
    open_meteo.respond_sequence(*[[grid_item(10.0, 180.0)] * size for size in chunks])

    resp = client.get("/api/weather/grid", params=grid_params(cols=GRID_MAX_DIM, rows=GRID_MAX_DIM))

    assert resp.status_code == 200
    assert len(resp.json()) == points
    assert open_meteo.call_count == len(chunks)
    assert all(len(call["params"]["latitude"].split(",")) <= GRID_REQUEST_MAX_POINTS for call in open_meteo.calls)


def test_the_grid_cap_fits_the_open_meteo_minute_budget():
    """One call per point against 600 per minute (SCRUM-194): a full view must fit, with headroom."""
    assert GRID_MAX_DIM * GRID_MAX_DIM <= 600


@pytest.mark.asyncio
async def test_a_forecast_hour_grid_writes_in_one_transaction(open_meteo, monkeypatch):
    # The store used to open its own connection per UTC hour, so one day cost 24 write
    # transactions on top of the read (SCRUM-274).
    open_meteo.respond(grid_payload(grid_hourly_item("2026-11-25T12:00")))
    opens: list[str] = []
    real_connection = grid_weather_cache.db_connection

    @contextmanager
    def counting():
        opens.append("open")
        with real_connection() as conn:
            yield conn

    monkeypatch.setattr(grid_weather_cache, "db_connection", counting)

    await get_grid_wind([(48.0, -122.0)], "best_match", datetime(2026, 11, 25, 12, tzinfo=UTC))

    assert len(opens) == 2  # one read, one write — not one per hour of the day


# ---------------------------------------------------------------------------
# SCRUM-267: a panned view reuses the points it already has
# ---------------------------------------------------------------------------


def test_grid_points_share_one_lattice_across_a_pan():
    """Every coordinate the two views overlap in is identical, so it can come from cache (SCRUM-267)."""
    before = grid_points(47.0, 49.0, -123.0, -121.0, 10, 10)
    after = grid_points(47.0, 49.0, -122.6, -120.6, 10, 10)  # panned 0.4° east

    assert len(before) == len(after) == 100
    # 9 of the 10 columns are the same coordinates; the pan revealed one new column.
    assert len(set(before) & set(after)) == 90


def test_grid_points_keep_the_spacing_the_view_asked_for():
    """Snapping moves where the samples land, never how far apart they are (SCRUM-267)."""
    points = grid_points(47.0, 49.0, -123.0, -121.0, 5, 4)
    lats = sorted({lat for lat, _ in points})
    lons = sorted({lon for _, lon in points})

    assert len(points) == 20
    assert all(b - a == pytest.approx(2.0 / 3.0) for a, b in zip(lats, lats[1:], strict=False))
    assert all(b - a == pytest.approx(0.5) for a, b in zip(lons, lons[1:], strict=False))


def test_a_panned_view_fetches_only_the_strip_it_revealed(client, open_meteo):
    """The overlap is served from SQLite, so a pan costs one request for its new columns (SCRUM-267)."""
    view = {"min_lat": 47.0, "max_lat": 49.0, "min_lon": -123.0, "max_lon": -121.0, "cols": 10, "rows": 10}
    settled = grid_points(view["min_lat"], view["max_lat"], view["min_lon"], view["max_lon"], 10, 10)
    open_meteo.respond([grid_item(9.0, 180.0)] * len(settled))
    assert client.get("/api/weather/grid", params=view).status_code == 200
    assert open_meteo.call_count == 1  # a 100-point view is one request

    panned = {**view, "min_lon": -122.6, "max_lon": -120.6}
    revealed = [
        point
        for point in grid_points(panned["min_lat"], panned["max_lat"], panned["min_lon"], panned["max_lon"], 10, 10)
        if point not in set(settled)
    ]
    open_meteo.respond([grid_item(11.0, 180.0)] * len(revealed))

    resp = client.get("/api/weather/grid", params=panned)

    assert resp.status_code == 200
    assert len(resp.json()) == 100  # the whole view comes back, cached and fetched together
    assert open_meteo.call_count == 2  # one request for the strip, not three for the view
    fetched = len(open_meteo.last_params["latitude"].split(","))
    assert fetched == len(revealed) < 100
    assert {round(p["wind_speed_knots"], 1) for p in resp.json()} == {9.0, 11.0}  # both halves present


@pytest.mark.asyncio
async def test_a_partial_hit_keeps_the_order_the_view_asked_for(open_meteo):
    """Cached and fetched points merge back into row-major order (SCRUM-267)."""
    points = [(47.0, -123.0), (47.0, -122.0), (48.0, -123.0), (48.0, -122.0)]
    insert_grid_row(47.0, -122.0, speed=7.0)
    insert_grid_row(48.0, -122.0, speed=8.0)
    open_meteo.respond(grid_payload(grid_item(20.0, 180.0), grid_item(21.0, 180.0)))

    result = await get_grid_wind(points, "best_match")

    assert [(p.latitude, p.longitude) for p in result] == points
    assert [p.wind_speed_knots for p in result] == [20.0, 7.0, 21.0, 8.0]
