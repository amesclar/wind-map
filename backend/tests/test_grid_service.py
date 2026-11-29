"""Unit tests for `grid_weather_service`: parsing, caching and temperatures (SCRUM-366 split)."""

from datetime import UTC, datetime

import pytest

from backend.app.config import COORD_CACHE_PRECISION as CACHE_PRECISION
from backend.app.services.grid_weather_service import get_grid_wind
from backend.app.units import coord_key as _cache_key
from factories import grid_hourly_item, grid_item, grid_payload, insert_grid_row

BBOX = {"min_lat": 47.0, "max_lat": 49.0, "min_lon": -123.0, "max_lon": -121.0}


def grid_params(**overrides) -> dict:
    return {**BBOX, "cols": 2, "rows": 2, **overrides}


# ---------------------------------------------------------------------------
# Unit: _cache_key
# ---------------------------------------------------------------------------


def test_cache_key_rounds_to_precision():
    lk, lnk = _cache_key(48.29391, -122.60641)
    assert lk == round(48.29391, CACHE_PRECISION)
    assert lnk == round(-122.60641, CACHE_PRECISION)


def test_cache_key_same_for_nearby_points():
    # Two points that differ only beyond CACHE_PRECISION decimal places
    # must share a cache key (intentional coarsening).
    epsilon = 10 ** -(CACHE_PRECISION + 1)
    k1 = _cache_key(48.29, -122.60)
    k2 = _cache_key(48.29 + epsilon, -122.60 + epsilon)
    assert k1 == k2


# ---------------------------------------------------------------------------
# Unit: get_grid_wind (current conditions, empty cache)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_fetch_single_point_dict_response(open_meteo):
    """Open-Meteo returns a plain dict for a single point; service wraps it correctly."""
    pts = [(48.29, -122.60)]
    open_meteo.respond(grid_payload(grid_item(15.0, 220.0)))

    result = await get_grid_wind(pts, "best_match")

    assert len(result) == 1
    assert result[0].latitude == 48.29
    assert result[0].longitude == -122.60
    assert result[0].wind_speed_knots == 15.0
    assert result[0].wind_direction_deg == 220.0


@pytest.mark.asyncio
async def test_points_carry_the_gust(open_meteo):
    """Barb pop-ups show gusts, so every grid point has to carry one (SCRUM-210)."""
    open_meteo.respond(grid_payload(grid_item(15.0, 220.0, gust=24.5)))

    result = await get_grid_wind([(48.29, -122.60)], "best_match")

    assert result[0].wind_gust_knots == 24.5


@pytest.mark.asyncio
async def test_missing_gust_stays_null(open_meteo):
    """An absent gust is unknown, not calm: the pop-up leaves the field out."""
    open_meteo.respond(grid_payload(grid_item(15.0, 220.0, gust=None)))

    result = await get_grid_wind([(48.29, -122.60)], "best_match")

    assert result[0].wind_gust_knots is None


@pytest.mark.asyncio
async def test_cached_points_keep_the_gust(open_meteo):
    insert_grid_row(48.29, -122.60, speed=7.0, gust=13.5)

    result = await get_grid_wind([(48.29, -122.60)], "best_match")

    assert open_meteo.call_count == 0
    assert result[0].wind_gust_knots == 13.5


@pytest.mark.asyncio
async def test_forecast_hour_points_carry_the_gust(open_meteo):
    open_meteo.respond(grid_payload(grid_hourly_item("2026-11-25T12:00", speed=12.0, gust=27.5)))

    result = await get_grid_wind([(48.0, -122.0)], "best_match", datetime(2026, 11, 25, 12, tzinfo=UTC))

    assert result[0].wind_gust_knots == 27.5


@pytest.mark.asyncio
async def test_fetch_multiple_points_array_response(open_meteo):
    """Open-Meteo returns a JSON array for multiple points."""
    pts = [(48.0, -122.0), (47.0, -121.0), (46.0, -120.0)]
    open_meteo.respond(grid_payload(grid_item(5.0, 90.0), grid_item(20.0, 180.0), grid_item(35.0, 270.0)))

    result = await get_grid_wind(pts, "best_match")

    assert len(result) == 3
    assert result[0].wind_speed_knots == 5.0
    assert result[1].wind_speed_knots == 20.0
    assert result[2].wind_speed_knots == 35.0
    # Each result preserves its original lat/lon (not the rounded cache key)
    assert result[1].latitude == 47.0
    assert result[1].longitude == -121.0


@pytest.mark.asyncio
async def test_null_wind_values_stay_null(open_meteo):
    """A missing value is no data, not calm wind and 32 °F (SCRUM-225)."""
    pts = [(48.0, -122.0)]
    item = {
        "current": {
            "wind_speed_10m": None,
            "wind_direction_10m": None,
            "temperature_2m": None,
        }
    }
    open_meteo.respond(grid_payload(item))

    result = await get_grid_wind(pts, "best_match")

    assert result[0].wind_speed_knots is None
    assert result[0].wind_direction_deg is None
    assert result[0].temperature_f is None


@pytest.mark.asyncio
async def test_partial_values_make_the_point_no_data(open_meteo):
    """A speed without a direction or temperature cannot be drawn, so the point is no data."""
    open_meteo.respond(grid_payload(grid_item(speed=12.0, direction=None, temp_c=None)))

    result = await get_grid_wind([(48.0, -122.0)], "best_match")

    assert result[0].wind_speed_knots is None
    assert result[0].wind_direction_deg is None
    assert result[0].temperature_f is None


@pytest.mark.asyncio
async def test_no_data_points_are_not_cached(open_meteo):
    """A null-only frame is a temporary gap; the next call must ask Open-Meteo again (SCRUM-225)."""
    item = {
        "current": {
            "wind_speed_10m": None,
            "wind_direction_10m": None,
            "temperature_2m": None,
        }
    }
    open_meteo.respond(grid_payload(item))

    await get_grid_wind([(48.0, -122.0)], "best_match")
    await get_grid_wind([(48.0, -122.0)], "best_match")

    assert open_meteo.call_count == 2


@pytest.mark.asyncio
async def test_fetch_non_best_match_model_adds_models_param(open_meteo):
    """A non-default model should be forwarded in the Open-Meteo request params."""
    open_meteo.respond(grid_payload(grid_item()))

    await get_grid_wind([(48.0, -122.0)], "ecmwf_ifs")

    assert open_meteo.last_params.get("models") == "ecmwf_ifs"


@pytest.mark.asyncio
async def test_fetch_best_match_omits_models_param(open_meteo):
    """best_match should NOT add a 'models' key to the request."""
    open_meteo.respond(grid_payload(grid_item()))

    await get_grid_wind([(48.0, -122.0)], "best_match")

    assert "models" not in open_meteo.last_params


# ---------------------------------------------------------------------------
# Unit: get_grid_wind (service layer with cache)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_grid_wind_empty_input(open_meteo):
    result = await get_grid_wind([])
    assert result == []
    assert open_meteo.call_count == 0


@pytest.mark.asyncio
async def test_get_grid_wind_cache_miss_then_hit(open_meteo):
    pts = [(48.0, -122.0), (47.0, -121.0)]
    open_meteo.respond(grid_payload(grid_item(12.0, 200.0), grid_item(8.0, 100.0)))

    # First call: cache miss → one HTTP request
    result1 = await get_grid_wind(pts, "best_match")
    assert open_meteo.call_count == 1
    assert len(result1) == 2

    # Second call: both points are cached → no HTTP request
    result2 = await get_grid_wind(pts, "best_match")
    assert open_meteo.call_count == 1  # still 1
    assert len(result2) == 2

    # Values are consistent across cache miss and hit
    speeds_first = {round(p.wind_speed_knots, 1) for p in result1}
    speeds_second = {round(p.wind_speed_knots, 1) for p in result2}
    assert speeds_first == speeds_second


@pytest.mark.asyncio
async def test_get_grid_wind_partial_cache_hit(open_meteo):
    """When some points are cached and others are not, only missing points are fetched."""
    insert_grid_row(48.0, -122.0, speed=7.0, direction=90.0, temperature_f=55.0)  # pre-seed one point

    pts = [(48.0, -122.0), (47.0, -121.0)]  # first is cached, second is not
    open_meteo.respond(grid_payload(grid_item(25.0, 270.0)))

    result = await get_grid_wind(pts, "best_match")

    assert open_meteo.call_count == 1  # fetched only the missing point
    assert open_meteo.last_params["latitude"] == "47.0"

    speeds = {round(p.wind_speed_knots, 1) for p in result}
    assert 7.0 in speeds  # from cache
    assert 25.0 in speeds  # from API


@pytest.mark.asyncio
async def test_get_grid_wind_expired_cache_refetches(open_meteo):
    """An expired cache entry should trigger a fresh API call."""
    insert_grid_row(48.0, -122.0, speed=3.0, direction=45.0, expires_in=-10)  # already expired

    pts = [(48.0, -122.0)]
    open_meteo.respond(grid_payload(grid_item(18.0, 180.0)))

    result = await get_grid_wind(pts, "best_match")

    # Stale value (3.0) replaced by fresh value (18.0)
    assert result[0].wind_speed_knots == 18.0


@pytest.mark.asyncio
async def test_get_grid_wind_caches_every_hour_of_the_day(open_meteo):
    """One response carries the whole UTC day, so a later hour of that day is a cache hit."""
    pts = [(48.0, -122.0), (47.0, -121.0)]
    open_meteo.respond(
        grid_payload(
            grid_hourly_item("2026-11-25T12:00", speed=12.0, direction=250.0, temp_c=15.0),
            grid_hourly_item("2026-11-25T12:00", speed=20.0, direction=90.0, temp_c=5.0),
        )
    )

    first = await get_grid_wind(pts, "best_match", datetime(2026, 11, 25, 12, tzinfo=UTC))
    assert open_meteo.call_count == 1
    assert first[0].wind_speed_knots == 12.0
    assert first[0].time == "2026-11-25T12:00"

    # A later hour of the same day comes from the rows stored by that one response.
    later = await get_grid_wind(pts, "best_match", datetime(2026, 11, 25, 18, tzinfo=UTC))
    assert open_meteo.call_count == 1
    assert later[0].time == "2026-11-25T18:00"
    assert later[0].wind_speed_knots == 1.0  # the payload's value for every other hour


@pytest.mark.asyncio
async def test_get_grid_wind_crosses_the_day_with_one_call_per_day(open_meteo):
    open_meteo.respond_sequence(
        grid_payload(grid_hourly_item("2026-11-25T23:00", speed=13.0)),
        grid_payload(grid_hourly_item("2026-11-26T01:00", speed=14.0)),
    )
    pts = [(48.0, -122.0)]

    await get_grid_wind(pts, "best_match", datetime(2026, 11, 25, 23, tzinfo=UTC))
    assert open_meteo.call_count == 1

    next_day = await get_grid_wind(pts, "best_match", datetime(2026, 11, 26, 1, tzinfo=UTC))
    assert open_meteo.call_count == 2  # a new UTC day needs its own response
    assert next_day[0].wind_speed_knots == 14.0
    assert next_day[0].time == "2026-11-26T01:00"


@pytest.mark.asyncio
async def test_get_grid_wind_different_models_cached_independently(open_meteo):
    """Cache entries are keyed by (lat, lon, model); same point with different model is a miss."""
    pts = [(48.0, -122.0)]
    open_meteo.respond(grid_payload(grid_item(10.0, 90.0)))

    await get_grid_wind(pts, "best_match")
    assert open_meteo.call_count == 1

    await get_grid_wind(pts, "ecmwf_ifs")
    assert open_meteo.call_count == 2  # different model → cache miss


# ---------------------------------------------------------------------------
# SCRUM-89: temperature for temperature-colored map barbs
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_fetch_returns_temperature_f_and_requests_temperature(open_meteo):
    """Grid points carry current temperature in °F, converted like the drawer (1 decimal)."""
    open_meteo.respond(grid_payload(grid_item(12.0, 200.0, temp_c=12.3)))

    result = await get_grid_wind([(48.0, -122.0)], "best_match")

    assert "temperature_2m" in open_meteo.last_params["current"]
    assert result[0].temperature_f == round(12.3 * 9 / 5 + 32, 1)  # 54.1


@pytest.mark.asyncio
async def test_get_grid_wind_caches_temperature(open_meteo):
    pts = [(48.0, -122.0)]
    open_meteo.respond(grid_payload(grid_item(12.0, 200.0, temp_c=20.0)))

    first = await get_grid_wind(pts, "best_match")
    # Second call is served from cache and keeps the temperature.
    second = await get_grid_wind(pts, "best_match")

    assert open_meteo.call_count == 1
    assert first[0].temperature_f == 68.0
    assert second[0].temperature_f == 68.0


@pytest.mark.asyncio
async def test_get_grid_wind_refetches_cached_rows_without_temperature(open_meteo):
    """A cached row with no temperature (e.g. written before SCRUM-89) is a cache miss."""
    insert_grid_row(48.0, -122.0, speed=7.0, direction=90.0, temperature_f=None)
    open_meteo.respond(grid_payload(grid_item(9.0, 100.0, temp_c=0.0)))

    result = await get_grid_wind([(48.0, -122.0)], "best_match")

    assert open_meteo.call_count == 1
    assert result[0].temperature_f == 32.0
    assert result[0].wind_speed_knots == 9.0


def test_grid_endpoint_includes_temperature_f(client, open_meteo):
    open_meteo.respond([grid_item(14.5, 225.0, temp_c=15.0)] * 4)

    resp = client.get(
        "/api/weather/grid",
        params={"min_lat": 47, "max_lat": 48, "min_lon": -123, "max_lon": -122, "cols": 2, "rows": 2},
    )

    assert resp.status_code == 200
    assert all(p["temperature_f"] == 59.0 for p in resp.json())
