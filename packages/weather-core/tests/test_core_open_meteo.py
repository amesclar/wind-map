"""The Open-Meteo provider: parameters, errors, retries and the fallback (SCRUM-92, 266, 692)."""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from weather_core.providers import open_meteo as client

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"
ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
FALLBACK_BASE = "http://10.8.0.2:8080"
FALLBACK_URL = f"{FALLBACK_BASE}/v1/forecast"
PATHS = {FORECAST_URL: "/v1/forecast", MARINE_URL: "/v1/marine", ELEVATION_URL: "/v1/elevation"}


@pytest.fixture(autouse=True)
def _clean_fallback():
    client.reset_fallback_state()


async def healthy(_base: str) -> bool:
    return True


async def unhealthy(_base: str) -> bool:
    return False


def quota() -> client.QuotaExceededError:
    return client.QuotaExceededError("Open-Meteo request limit reached", reset_at=None)


def stub(monkeypatch, *outcomes):
    """Answer each GET with a JSON body, a status code, or by raising the given exception."""
    calls: list[str] = []
    remaining = list(outcomes)

    async def fake_get(self, url, **kwargs):
        calls.append(url)
        outcome = remaining.pop(0) if len(remaining) > 1 else remaining[0]
        if isinstance(outcome, BaseException):
            raise outcome
        if isinstance(outcome, int):
            headers = {"Retry-After": "0.25"} if outcome in (429, 503) else {}
            return httpx.Response(
                outcome, json={"reason": "throttled"}, headers=headers, request=httpx.Request("GET", url)
            )
        return httpx.Response(200, json=outcome, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    return calls


def stub_status(monkeypatch, status: int, body: dict) -> None:
    async def fake_get(self, url, **kwargs):
        return httpx.Response(status, json=body, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)


@pytest.fixture
def no_sleep(monkeypatch):
    async def fake_sleep(_seconds: float) -> None:
        return None

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)


# ---------------------------------------------------------------------------
# Parameters and errors
# ---------------------------------------------------------------------------


def test_forecast_params_omit_models_for_the_default_and_provider_only_models():
    assert client.forecast_params("best_match") == {"wind_speed_unit": "kn"}
    assert client.forecast_params("nws_ndfd", provider_only=frozenset({"nws_ndfd"})) == {"wind_speed_unit": "kn"}
    assert client.forecast_params("gfs_seamless") == {"wind_speed_unit": "kn", "models": "gfs_seamless"}


def test_quota_reset_at_prefers_the_epoch_header_and_falls_back_to_retry_after():
    request = httpx.Request("GET", FORECAST_URL)
    epoch = httpx.Response(429, headers={"X-RateLimit-Reset": "1795478429"}, request=request)
    assert client.quota_reset_at(epoch) == datetime.fromtimestamp(1795478429, UTC)

    now = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)
    after = httpx.Response(429, headers={"Retry-After": "90"}, request=request)
    assert client.quota_reset_at(after, now) == now + timedelta(seconds=90)

    unusable = httpx.Response(429, headers={"X-RateLimit-Reset": "soon", "Retry-After": "90"}, request=request)
    assert client.quota_reset_at(unusable, now) == now + timedelta(seconds=90)
    assert client.quota_reset_at(httpx.Response(429, request=request)) is None


@pytest.mark.asyncio
async def test_a_coverage_400_is_its_own_error_and_other_400s_are_not(monkeypatch):
    stub_status(monkeypatch, 400, {"reason": "No data is available for this location"})
    with pytest.raises(client.CoverageError):
        await client.get_json(FORECAST_URL, {}, retries=0)

    stub_status(monkeypatch, 400, {"reason": "bad"})
    with pytest.raises(httpx.HTTPStatusError):
        await client.get_json(FORECAST_URL, {}, retries=0)


@pytest.mark.asyncio
async def test_a_429_is_retried_with_retry_after_then_becomes_a_quota_error(monkeypatch, no_sleep):
    stub(monkeypatch, 200)
    assert await client.get_json(FORECAST_URL, {}) == {"reason": "throttled"}

    stub(monkeypatch, 429)
    with pytest.raises(client.QuotaExceededError) as raised:
        await client.get_json(FORECAST_URL, {}, retries=2)
    assert raised.value.reset_at is not None


@pytest.mark.asyncio
async def test_the_quota_message_is_the_applications(monkeypatch, no_sleep):
    stub(monkeypatch, 429)
    with pytest.raises(client.QuotaExceededError, match="planner wording"):
        await client.get_json(FORECAST_URL, {}, retries=0, quota_message="planner wording")


@pytest.mark.asyncio
async def test_the_hooks_are_called_per_attempt_and_per_reply(monkeypatch, no_sleep):
    stub(monkeypatch, 503, 200)
    spent = 0
    seen = []

    def spend() -> None:
        nonlocal spent
        spent += 1

    await client.get_json(
        FORECAST_URL,
        {},
        retries=1,
        spend=spend,
        on_response=lambda reply: seen.append(reply.status_code),
    )

    assert spent == 2
    assert seen == [503, 200]


@pytest.mark.asyncio
async def test_a_malformed_body_is_an_http_error(monkeypatch):
    async def fake_get(self, url, **kwargs):
        return httpx.Response(200, content=b"<html>", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    with pytest.raises(httpx.HTTPError):
        await client.get_json(FORECAST_URL, {}, retries=0)


# ---------------------------------------------------------------------------
# The self-hosted fallback (SCRUM-266)
# ---------------------------------------------------------------------------


def test_only_the_configured_urls_have_a_twin():
    assert client.fallback_url(FORECAST_URL, "", PATHS) is None
    assert client.fallback_url(FORECAST_URL, FALLBACK_BASE, PATHS) == FALLBACK_URL
    assert client.fallback_url(MARINE_URL, FALLBACK_BASE, PATHS) == f"{FALLBACK_BASE}/v1/marine"
    assert client.fallback_url("https://geocoding-api.open-meteo.com/v1/search", FALLBACK_BASE, PATHS) is None


@pytest.mark.asyncio
async def test_a_public_429_is_served_by_the_fallback(monkeypatch):
    calls = stub(monkeypatch, quota(), {"ok": True})

    body = await client.get_json(
        FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
    )

    assert body == {"ok": True}
    assert calls == [FORECAST_URL, FALLBACK_URL]


@pytest.mark.asyncio
async def test_a_400_is_not_moved_to_the_fallback(monkeypatch):
    calls = stub(monkeypatch, 400)

    with pytest.raises(httpx.HTTPStatusError):
        await client.get_json(
            FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
        )

    assert calls == [FORECAST_URL]


@pytest.mark.asyncio
async def test_a_dead_fallback_keeps_the_public_error_and_makes_no_second_call(monkeypatch):
    calls = stub(monkeypatch, quota())

    with pytest.raises(client.QuotaExceededError):
        await client.get_json(
            FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=unhealthy
        )

    assert calls == [FORECAST_URL]


@pytest.mark.asyncio
async def test_both_providers_throttled_keeps_the_quota_error(monkeypatch):
    calls = stub(monkeypatch, quota(), quota())

    with pytest.raises(client.QuotaExceededError):
        await client.get_json(
            FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
        )

    assert calls == [FORECAST_URL, FALLBACK_URL]


@pytest.mark.asyncio
async def test_the_provider_that_answered_is_preferred_during_the_cooldown(monkeypatch):
    stub(monkeypatch, quota(), {"ok": True})
    await client.get_json(
        FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
    )

    calls = stub(monkeypatch, {"ok": True})
    await client.get_json(
        FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
    )

    assert calls == [FALLBACK_URL]


@pytest.mark.asyncio
async def test_a_preferred_fallback_that_dies_falls_back_to_the_public_api(monkeypatch):
    stub(monkeypatch, quota(), {"ok": True})
    await client.get_json(
        FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
    )

    calls = stub(
        monkeypatch,
        httpx.ConnectError("down", request=httpx.Request("GET", FALLBACK_URL)),
        {"ok": True},
    )
    await client.get_json(
        FORECAST_URL, {}, retries=0, fallback_base=FALLBACK_BASE, primary_paths=PATHS, health_check=healthy
    )

    assert calls == [FALLBACK_URL, FORECAST_URL]


@pytest.mark.asyncio
async def test_the_health_probe_is_cached_both_ways(monkeypatch):
    calls = stub(monkeypatch, {"ok": True})
    assert await client.fallback_healthy(FALLBACK_BASE) is True
    assert await client.fallback_healthy(FALLBACK_BASE) is True
    assert calls == [FALLBACK_URL]

    client.reset_fallback_state()
    calls = stub(monkeypatch, 503)
    assert await client.fallback_healthy(FALLBACK_BASE) is False
    assert await client.fallback_healthy(FALLBACK_BASE) is False
    assert len(calls) == 1
