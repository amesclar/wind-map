"""SCRUM-351: the upstream proxy endpoints are limited per client, and a cache hit is free.

The bucket is charged where an upstream call is about to be made, so a grid request the SQLite
cache answers never spends a token. These tests cover the bucket itself, the 429 the middleware
returns, and the two behaviours that make the limit fair: cache hits cost nothing, and only the
routes that go upstream are limited at all.
"""

import pytest

from backend.app import config
from backend.app.services import rate_limit
from factories import grid_item

BBOX = {"min_lat": 47.0, "max_lat": 49.0, "min_lon": -123.0, "max_lon": -121.0}


def _grid(client, min_lon: float):
    """One view at a distinct longitude, so it cannot be answered from another view's cache."""
    return client.get(
        "/api/weather/grid",
        params={**BBOX, "min_lon": min_lon, "max_lon": min_lon + 2.0, "cols": 2, "rows": 2},
    )


def _geocode(client, query: str):
    """One geocode search: no cache, exactly one upstream call, which is what spends a token."""
    return client.get("/api/geocode", params={"q": query})


@pytest.fixture
def limited(monkeypatch):
    monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", True)
    rate_limit.reset(per_minute=1, burst=2)
    yield
    rate_limit.reset()


# ---------------------------------------------------------------------------
# Unit: the bucket
# ---------------------------------------------------------------------------


def test_the_bucket_allows_the_burst_then_asks_to_wait():
    now = [0.0]
    bucket = rate_limit.TokenBucket(per_minute=60, burst=2, clock=lambda: now[0])

    assert bucket.try_spend("a") is None
    assert bucket.try_spend("a") is None
    # One token a second at 60/minute: the third call waits a second.
    assert bucket.try_spend("a") == 1


def test_the_bucket_refills_over_time():
    now = [0.0]
    bucket = rate_limit.TokenBucket(per_minute=60, burst=1, clock=lambda: now[0])
    assert bucket.try_spend("a") is None
    now[0] += 1.0
    assert bucket.try_spend("a") is None


def test_the_bucket_is_per_client():
    now = [0.0]
    bucket = rate_limit.TokenBucket(per_minute=1, burst=1, clock=lambda: now[0])

    assert bucket.try_spend("192.0.2.1") is None
    assert bucket.try_spend("192.0.2.1") is not None
    assert bucket.try_spend("192.0.2.2") is None


def test_an_upstream_call_outside_a_request_spends_nothing(monkeypatch):
    """A direct service call (a test, a background task) has no client to charge."""
    monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", True)
    rate_limit.reset(per_minute=1, burst=1)

    for _ in range(3):
        rate_limit.spend()


def test_only_the_routes_that_go_upstream_are_limited():
    assert rate_limit.applies_to("/api/weather/grid")
    assert rate_limit.applies_to("/api/weather/point")
    assert rate_limit.applies_to("/api/waves/grid")
    assert rate_limit.applies_to("/api/currents/point")
    assert rate_limit.applies_to("/api/tides/point")
    assert rate_limit.applies_to("/api/geocode")
    assert rate_limit.applies_to("/api/map/google-session")
    assert not rate_limit.applies_to("/api/locations")
    assert not rate_limit.applies_to("/api/health")
    assert not rate_limit.applies_to("/")
    assert not rate_limit.applies_to("/assets/index.js")


# ---------------------------------------------------------------------------
# Middleware: 429, Retry-After and the free cache hit
# ---------------------------------------------------------------------------


def test_a_loop_of_upstream_requests_is_throttled(client, open_meteo, limited):
    open_meteo.respond({"results": []})

    first = _geocode(client, "Seattle")
    second = _geocode(client, "Boston")
    third = _geocode(client, "Denver")

    assert first.status_code == 200
    assert second.status_code == 200
    assert third.status_code == 429
    assert third.json()["detail"]["code"] == "rate_limited"
    assert third.json()["detail"]["retry_after"] >= 1
    assert third.headers["Retry-After"] == str(third.json()["detail"]["retry_after"])
    # The refused request never reached upstream.
    assert open_meteo.call_count == 2


def test_a_cached_grid_request_costs_no_token(client, open_meteo, limited):
    """The bucket holds one token: a cache hit cannot spend it, or the repeat would be refused."""
    rate_limit.reset(per_minute=1, burst=1)
    open_meteo.respond([grid_item()] * 4)

    assert _grid(client, -123.0).status_code == 200
    assert _grid(client, -123.0).status_code == 200
    assert _grid(client, -123.0).status_code == 200

    assert open_meteo.call_count == 1


def test_an_unlimited_route_still_answers_when_the_bucket_is_empty(client, open_meteo, limited):
    open_meteo.respond({"results": []})
    assert _geocode(client, "Seattle").status_code == 200
    assert _geocode(client, "Boston").status_code == 200
    assert _geocode(client, "Denver").status_code == 429

    assert client.get("/api/locations").status_code == 200
    assert client.get("/api/health").status_code == 200


def test_the_limit_is_off_by_default(client, open_meteo):
    """The suite runs with limits off (conftest); the deployment turns them on explicitly."""
    open_meteo.respond({"results": []})
    rate_limit.reset(per_minute=1, burst=1)

    for query in ("Seattle", "Boston", "Denver", "Boise"):
        assert _geocode(client, query).status_code == 200
