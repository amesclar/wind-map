"""Self-hosted Open-Meteo fallback (SCRUM-266)."""

import httpx
import pytest

from backend.app import open_meteo_config
from backend.app.config import OPEN_METEO_ELEVATION_URL, OPEN_METEO_FORECAST_URL, OPEN_METEO_MARINE_URL
from backend.app.services import open_meteo
from factories import FORECAST_URL, forecast_payload, http_response

FALLBACK_BASE = "http://10.8.0.2:8080"
FALLBACK_URL = f"{FALLBACK_BASE}/v1/forecast"


@pytest.fixture(autouse=True)
def _fallback_off(monkeypatch):
    """No test sees a fallback unless it configures one, and no cooldown leaks between tests."""
    monkeypatch.delenv(open_meteo_config.FALLBACK_BASE_URL_VARIABLE, raising=False)
    open_meteo.reset_fallback_state()


def _configure(monkeypatch, base: str = FALLBACK_BASE) -> None:
    monkeypatch.setenv(open_meteo_config.FALLBACK_BASE_URL_VARIABLE, base)


def _stub(monkeypatch, *outcomes):
    """Answer each GET with a JSON body, a status code, or by raising the given exception."""
    calls: list[str] = []
    remaining = list(outcomes)

    async def fake_get(self, url, **kwargs):
        calls.append(url)
        outcome = remaining.pop(0) if len(remaining) > 1 else remaining[0]
        if isinstance(outcome, BaseException):
            raise outcome
        if isinstance(outcome, int):
            return http_response({"reason": "throttled"}, status=outcome, url=url)
        return http_response(outcome, url=url)

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    return calls


async def _healthy(_base: str) -> bool:
    return True


async def _unhealthy(_base: str) -> bool:
    return False


def quota() -> open_meteo.QuotaExceededError:
    return open_meteo.QuotaExceededError("Open-Meteo request limit reached", reset_at=None)


# ---------------------------------------------------------------------------
# With no fallback configured, today's behaviour is untouched
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_without_a_fallback_the_public_error_is_unchanged(monkeypatch):
    calls = _stub(monkeypatch, quota())

    with pytest.raises(open_meteo.QuotaExceededError):
        await open_meteo.get_json(FORECAST_URL, {}, retries=0)

    assert calls == [FORECAST_URL]


def test_without_a_fallback_only_the_known_urls_have_a_twin(monkeypatch):
    assert open_meteo._fallback_url(OPEN_METEO_FORECAST_URL) is None

    _configure(monkeypatch)

    assert open_meteo._fallback_url(OPEN_METEO_FORECAST_URL) == FALLBACK_URL
    assert open_meteo._fallback_url(OPEN_METEO_MARINE_URL) == f"{FALLBACK_BASE}/v1/marine"
    assert open_meteo._fallback_url(OPEN_METEO_ELEVATION_URL) == f"{FALLBACK_BASE}/v1/elevation"
    assert open_meteo._fallback_url("https://geocoding-api.open-meteo.com/v1/search") is None


# ---------------------------------------------------------------------------
# A throttled or unavailable public API is served once by the fallback
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_public_429_is_served_by_the_fallback(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    calls = _stub(monkeypatch, quota(), {"ok": True})

    assert await open_meteo.get_json(FORECAST_URL, {}, retries=0) == {"ok": True}
    assert calls == [FORECAST_URL, FALLBACK_URL]


@pytest.mark.asyncio
async def test_a_public_503_is_served_by_the_fallback(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    calls = _stub(monkeypatch, 503, {"ok": True})

    assert await open_meteo.get_json(FORECAST_URL, {}, retries=0) == {"ok": True}
    assert calls == [FORECAST_URL, FALLBACK_URL]


@pytest.mark.asyncio
async def test_a_400_is_not_moved_to_the_fallback(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    calls = _stub(monkeypatch, 400)

    with pytest.raises(httpx.HTTPStatusError):
        await open_meteo.get_json(FORECAST_URL, {}, retries=0)

    assert calls == [FORECAST_URL]


# ---------------------------------------------------------------------------
# A dead fallback costs nothing and leaves today's error
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_dead_fallback_keeps_the_public_error_and_makes_no_second_call(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _unhealthy)
    calls = _stub(monkeypatch, quota())

    with pytest.raises(open_meteo.QuotaExceededError):
        await open_meteo.get_json(FORECAST_URL, {}, retries=0)

    assert calls == [FORECAST_URL]


@pytest.mark.asyncio
async def test_when_both_providers_are_throttled_the_quota_error_survives(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    calls = _stub(monkeypatch, quota(), quota())

    with pytest.raises(open_meteo.QuotaExceededError):
        await open_meteo.get_json(FORECAST_URL, {}, retries=0)

    assert calls == [FORECAST_URL, FALLBACK_URL]


# ---------------------------------------------------------------------------
# The answering provider is preferred for a cooldown window
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_provider_that_answered_is_preferred_during_the_cooldown(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    _stub(monkeypatch, quota(), {"ok": True})
    await open_meteo.get_json(FORECAST_URL, {}, retries=0)

    calls = _stub(monkeypatch, {"ok": True})

    assert await open_meteo.get_json(FORECAST_URL, {}, retries=0) == {"ok": True}
    assert calls == [FALLBACK_URL]


@pytest.mark.asyncio
async def test_a_preferred_fallback_that_stops_answering_falls_back_to_the_public_api(monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    _stub(monkeypatch, quota(), {"ok": True})
    await open_meteo.get_json(FORECAST_URL, {}, retries=0)  # the fallback is now preferred

    calls = _stub(
        monkeypatch,
        httpx.ConnectError("down", request=httpx.Request("GET", FALLBACK_URL)),
        {"ok": True},
    )

    assert await open_meteo.get_json(FORECAST_URL, {}, retries=0) == {"ok": True}
    assert calls == [FALLBACK_URL, FORECAST_URL]


# ---------------------------------------------------------------------------
# The health probe has its own cache
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_healthy_probe_is_cached(monkeypatch):
    calls = _stub(monkeypatch, {"ok": True})

    assert await open_meteo._fallback_healthy(FALLBACK_BASE) is True
    assert await open_meteo._fallback_healthy(FALLBACK_BASE) is True

    assert calls == [FALLBACK_URL]


@pytest.mark.asyncio
async def test_an_unhealthy_probe_is_cached_too(monkeypatch):
    calls = _stub(monkeypatch, 503)

    assert await open_meteo._fallback_healthy(FALLBACK_BASE) is False
    assert await open_meteo._fallback_healthy(FALLBACK_BASE) is False

    assert len(calls) == 1


# ---------------------------------------------------------------------------
# The routes see the same answers
# ---------------------------------------------------------------------------


def test_the_point_route_is_served_by_the_fallback(client, monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _healthy)
    calls = _stub(monkeypatch, quota(), forecast_payload())

    response = client.get("/api/weather/point", params={"lat": 48.78, "lon": -121.94})

    assert response.status_code == 200
    assert response.json()["current"]["wind_speed_knots"] is not None
    assert calls == [FORECAST_URL, FALLBACK_URL]


def test_the_point_route_keeps_the_quota_503_when_the_fallback_is_dead(client, monkeypatch):
    _configure(monkeypatch)
    monkeypatch.setattr(open_meteo, "_fallback_healthy", _unhealthy)
    _stub(monkeypatch, quota())

    response = client.get("/api/weather/point", params={"lat": 48.0, "lon": -122.0})

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "open_meteo_quota_exhausted"
