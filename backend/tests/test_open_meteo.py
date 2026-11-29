"""Shared Open-Meteo client (SCRUM-92)."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest

from backend.app.services import open_meteo as client
from factories import FORECAST_URL


def test_forecast_params_omit_models_for_best_match():
    assert client.forecast_params("best_match") == {"wind_speed_unit": "kn"}


def test_forecast_params_include_models_otherwise():
    assert client.forecast_params("gfs_seamless") == {"wind_speed_unit": "kn", "models": "gfs_seamless"}


@pytest.mark.asyncio
async def test_get_json_returns_decoded_body_and_sends_params(open_meteo):
    open_meteo.respond({"ok": True})

    assert await client.get_json(FORECAST_URL, {"a": 1}) == {"ok": True}
    assert open_meteo.calls[0]["url"] == FORECAST_URL
    assert open_meteo.last_params == {"a": 1}


@pytest.mark.asyncio
async def test_get_json_raises_a_coverage_error_for_the_no_data_400(open_meteo):
    """The regional-coverage 400 is its own error, so the grid can split instead of failing (SCRUM-231)."""
    open_meteo.respond({"error": True, "reason": "No data is available for this location"}, status=400)

    with pytest.raises(client.CoverageError) as raised:
        await client.get_json(FORECAST_URL, {})

    assert isinstance(raised.value, httpx.HTTPError)
    assert raised.value.request is not None


@pytest.mark.asyncio
async def test_get_json_raises_for_error_status(open_meteo):
    open_meteo.respond({"reason": "bad"}, status=400)

    with pytest.raises(httpx.HTTPStatusError):
        await client.get_json(FORECAST_URL, {})


@pytest.mark.asyncio
def _status_sequence(monkeypatch, statuses: list[int], retry_after: str | None = None):
    """Replace the client's GET with a sequence of statuses; returns the call count list."""
    calls: list[int] = []

    async def fake_get(self, url, **kwargs):
        calls.append(1)
        status = statuses[min(len(calls) - 1, len(statuses) - 1)]
        headers = {"Retry-After": retry_after} if retry_after and status != 200 else {}
        body = {"ok": True} if status == 200 else {"reason": "throttled"}
        return httpx.Response(status, json=body, headers=headers, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    return calls


@pytest.mark.asyncio
async def test_get_json_retries_429_with_retry_after_then_succeeds(monkeypatch):
    sleeps: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(client.asyncio, "sleep", fake_sleep)
    calls = _status_sequence(monkeypatch, [429, 200], retry_after="0.25")

    assert await client.get_json(FORECAST_URL, {}, retries=1) == {"ok": True}
    assert len(calls) == 2
    assert sleeps == [0.25]


@pytest.mark.asyncio
async def test_get_json_raises_after_exhausting_retries(monkeypatch):
    sleeps: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(client.asyncio, "sleep", fake_sleep)
    calls = _status_sequence(monkeypatch, [429], retry_after="1")

    with pytest.raises(client.QuotaExceededError) as raised:
        await client.get_json(FORECAST_URL, {}, retries=2)
    assert len(calls) == 3
    assert sleeps == [1, 1]
    assert raised.value.reset_at is not None


@pytest.mark.asyncio
async def test_get_json_does_not_retry_other_client_errors(monkeypatch):
    sleeps: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(client.asyncio, "sleep", fake_sleep)
    calls = _status_sequence(monkeypatch, [400])

    with pytest.raises(httpx.HTTPStatusError):
        await client.get_json(FORECAST_URL, {}, retries=3)
    assert len(calls) == 1
    assert sleeps == []


def test_quota_reset_at_prefers_the_epoch_header():
    request = httpx.Request("GET", FORECAST_URL)
    response = httpx.Response(
        429,
        headers={"X-RateLimit-Reset": "1795478429", "Retry-After": "5396"},
        request=request,
    )

    assert client.quota_reset_at(response) == datetime.fromtimestamp(1795478429, UTC)


def test_quota_reset_at_falls_back_to_retry_after():
    request = httpx.Request("GET", FORECAST_URL)
    response = httpx.Response(429, headers={"Retry-After": "90"}, request=request)
    now = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)

    assert client.quota_reset_at(response, now) == now + timedelta(seconds=90)


def test_quota_reset_at_ignores_an_unusable_epoch_header():
    request = httpx.Request("GET", FORECAST_URL)
    response = httpx.Response(
        429,
        headers={"X-RateLimit-Reset": "soon", "Retry-After": "90"},
        request=request,
    )
    now = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)

    assert client.quota_reset_at(response, now) == now + timedelta(seconds=90)


def test_quota_reset_at_is_none_without_usable_headers():
    assert client.quota_reset_at(httpx.Response(429, request=httpx.Request("GET", FORECAST_URL))) is None
    unusable = httpx.Response(429, headers={"Retry-After": "later"}, request=httpx.Request("GET", FORECAST_URL))
    assert client.quota_reset_at(unusable) is None


def test_retry_delay_falls_back_without_a_usable_header():
    """The header is obeyed exactly; without one the wait doubles, jittered between half and full.

    Jitter arrived with the shared policy (SCRUM-359): the grid asks for many hours at once, and an
    un-jittered backoff brought the whole burst back at the same instant.
    """
    request = httpx.Request("GET", FORECAST_URL)
    assert client.retry_delay(httpx.Response(429, headers={"Retry-After": "7"}, request=request), 0) == 5.0
    zero = client.retry_delay(httpx.Response(429, headers={"Retry-After": "soon"}, request=request), 0)
    assert 0.25 <= zero <= 0.5
    first = client.retry_delay(httpx.Response(429, headers={"Retry-After": "soon"}, request=request), 1)
    assert 0.5 <= first <= 1.0
    third = client.retry_delay(httpx.Response(429, request=request), 3)
    assert 2.0 <= third <= 4.0


@pytest.mark.asyncio
async def test_get_json_reports_invalid_json_as_http_error(monkeypatch):
    """A malformed body is an upstream failure (502 in the routers), not a 500."""

    async def fake_get(self, url, **kwargs):
        return httpx.Response(200, content=b"<html>not json", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    with pytest.raises(httpx.HTTPError):
        await client.get_json(FORECAST_URL, {})


# ---------------------------------------------------------------------------
# SCRUM-174: one pooled client per loop, one retry policy
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_json_reuses_the_same_client(open_meteo):
    """Repeated calls keep one AsyncClient, so the connection pool and TLS session are reused."""
    open_meteo.respond({"ok": True})

    await client.get_json(FORECAST_URL, {})
    shared = client._client()
    await client.get_json(FORECAST_URL, {})

    assert client._client() is shared


@pytest.mark.asyncio
async def test_close_client_releases_the_shared_client():
    shared = client._client()

    await client.close_client()

    assert client._client() is not shared


@pytest.mark.asyncio
async def test_get_json_retries_a_transient_connection_error(monkeypatch):
    """SCRUM-176: the retry budget also covers transport failures, retried immediately."""
    calls: list[int] = []

    async def fake_get(self, url, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            raise httpx.ConnectError("connection reset", request=httpx.Request("GET", url))
        return httpx.Response(200, json={"ok": True}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    assert await client.get_json(FORECAST_URL, {}, retries=1) == {"ok": True}
    assert len(calls) == 2


@pytest.mark.asyncio
async def test_get_json_gives_up_after_the_connection_retries(monkeypatch):
    calls: list[int] = []

    async def fake_get(self, url, **kwargs):
        calls.append(1)
        raise httpx.ConnectTimeout("no route", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)

    with pytest.raises(httpx.ConnectTimeout):
        await client.get_json(FORECAST_URL, {}, retries=1)
    assert len(calls) == 2
