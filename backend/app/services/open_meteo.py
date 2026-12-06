"""Shared Open-Meteo HTTP client (SCRUM-92).

All forecast, grid and geocoding requests go through `get_json`, so timeouts, retries
and the model rule live in one place. Callers handle `httpx.HTTPError`.
"""

import asyncio
import logging
import os
import time
import weakref
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from backend.app import open_meteo_config
from backend.app.config import (
    DEFAULT_MODEL,
    OPEN_METEO_ELEVATION_URL,
    OPEN_METEO_FORECAST_URL,
    OPEN_METEO_MARINE_URL,
    OPEN_METEO_RETRIES,
    OPEN_METEO_TIMEOUT_SECONDS,
    PROVIDER_ONLY_MODELS,
)
from backend.app.services import open_meteo_usage, rate_limit, upstream

logger = logging.getLogger(__name__)

# Open-Meteo throttles with 429 and occasionally returns a transient gateway error. Retrying those
# briefly (SCRUM-166) keeps a range export from turning a momentary limit into a failed hour.
# The shared policy (SCRUM-359); re-exported because callers and tests read it from here.
RETRYABLE_STATUS = upstream.RETRYABLE_STATUS
MAX_RETRY_WAIT_SECONDS = upstream.MAX_RETRY_WAIT_SECONDS

# One pooled client per event loop (SCRUM-174). Creating a client per request threw away the
# connection pool, so every grid pan paid a new TCP + TLS handshake; with the process-wide
# loop in the container a single client is reused for every upstream call.
_CLIENTS: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, httpx.AsyncClient] = weakref.WeakKeyDictionary()


def _client() -> httpx.AsyncClient:
    """The shared client for the running loop, created on first use."""
    loop = asyncio.get_running_loop()
    client = _CLIENTS.get(loop)
    if client is None:
        client = httpx.AsyncClient()
        _CLIENTS[loop] = client
    return client


def shared_client() -> httpx.AsyncClient:
    """The pooled client, for a caller that needs its own headers or timeout (SCRUM-285).

    NWS used to open a client per request and so paid a handshake for each of the two documents a
    forecast needs, with no connection ever reused. The pool is keyed by loop, so this is the same
    object `get_json` uses and `close_client` closes at shutdown.
    """
    return _client()


async def close_client() -> None:
    """Close the shared client for the running loop (app shutdown). Safe to call twice."""
    client = _CLIENTS.pop(asyncio.get_running_loop(), None)
    if client is not None:
        await client.aclose()


# Open-Meteo answers this 400 when any point of a request is outside a regional model's domain.
# It is the only 400 that means "coverage", not "bad request", so the grid can split the batch
# instead of failing the view (SCRUM-229, SCRUM-231).
COVERAGE_REASON = "no data is available for this location"


class CoverageError(httpx.HTTPError):
    """The upstream has no data for the requested location(s).

    Raised only for the exact coverage 400 above; every other 400 keeps its HTTPStatusError so a
    malformed request is never mistaken for a point outside a model's domain.
    """

    def __init__(
        self, message: str = "No data is available for this location", *, request: httpx.Request | None = None
    ):
        super().__init__(message)
        self.request = request


def is_coverage_rejection(response: httpx.Response) -> bool:
    """True when `response` is the coverage 400, identified by its reason rather than its status."""
    if response.status_code != 400:
        return False
    try:
        body = response.json()
    except ValueError:
        return False
    reason = body.get("reason") if isinstance(body, dict) else None
    return isinstance(reason, str) and reason.strip().lower() == COVERAGE_REASON


class QuotaExceededError(httpx.HTTPError):
    """Open-Meteo is still throttling after every retry (SCRUM-170).

    `reset_at` is the upstream's advertised reset instant when it sent one, so the UI can say
    when data will return instead of only reporting a generic upstream failure.
    """

    def __init__(self, message: str, *, reset_at: datetime | None, request: httpx.Request | None = None):
        super().__init__(message)
        self.request = request
        self.reset_at = reset_at


def quota_reset_at(response: httpx.Response, now: datetime | None = None) -> datetime | None:
    """The instant Open-Meteo says the limit resets, from its headers when present."""
    reset = response.headers.get("x-ratelimit-reset")
    if reset:
        try:
            return datetime.fromtimestamp(float(reset), UTC)
        except TypeError, ValueError:
            pass
    retry_after = response.headers.get("retry-after")
    if retry_after:
        try:
            return (now or datetime.now(UTC)) + timedelta(seconds=max(0.0, float(retry_after)))
        except TypeError, ValueError:
            pass
    return None


def retry_delay(response: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retry `attempt`: Retry-After when sent, else 0.5 s, 1 s, 2 s, … jittered.

    The calculation itself lives in the shared policy (SCRUM-359); this name stays because the
    Open-Meteo client and its tests refer to it, and because it is the seam a test patches.
    """
    return upstream.retry_delay(response, attempt)


def forecast_params(model: str) -> dict[str, Any]:
    """Parameters every forecast request shares: speeds in knots, plus `models` unless
    Open-Meteo should choose (best_match).

    A provider-only model (NDFD) has no Open-Meteo id, so the wind grid keeps asking for the
    default rather than failing on a model Open-Meteo does not know (SCRUM-245 prototype).
    """
    params: dict[str, Any] = {"wind_speed_unit": "kn"}
    if model and model != DEFAULT_MODEL and model not in PROVIDER_ONLY_MODELS:
        params["models"] = model
    return params


# Self-hosted fallback (SCRUM-266). The public API stays primary: a 429 or 503 moves the same
# request to the instance at OPEN_METEO_FALLBACK_BASE_URL, and whichever provider answered is tried
# first for a cooldown window, so a throttled minute pays one extra attempt rather than one per
# request. A short cached probe keeps a dead fallback from costing a timeout every time. Only the
# provider is logged, never the request parameters (SCRUM-253).
FALLBACK_STATUS = frozenset({429, 503})
FALLBACK_PROBE_TIMEOUT_SECONDS = 2.0
FALLBACK_PROBE_TTL_SECONDS = 30.0
FALLBACK_COOLDOWN_SECONDS = 300.0


class _FallbackState:
    """The provider that answered last, how long to prefer it, and the last health probe."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.preferred = "public"
        self.until = 0.0
        self.probe: tuple[float, bool] | None = None


_fallback = _FallbackState()


def reset_fallback_state() -> None:
    """Forget the preferred provider and the cached probe (tests call this between cases)."""
    _fallback.reset()


def fallback_base_url() -> str:
    """The configured self-hosted base, or "" when the fallback is off."""
    return open_meteo_config.normalize_base(os.getenv(open_meteo_config.FALLBACK_BASE_URL_VARIABLE), "")


def _fallback_url(url: str) -> str | None:
    """The fallback twin of a primary URL, or None when this URL has no fallback."""
    base = fallback_base_url()
    if not base:
        return None
    path = {
        OPEN_METEO_FORECAST_URL: "/v1/forecast",
        OPEN_METEO_ELEVATION_URL: "/v1/elevation",
        OPEN_METEO_MARINE_URL: "/v1/marine",
    }.get(url)
    return None if path is None else f"{base}{path}"


def _switchable(error: BaseException) -> bool:
    """True when the provider is throttling or unavailable, so the other one should try."""
    if isinstance(error, QuotaExceededError):
        return True  # a 429, translated once its retries are spent
    if isinstance(error, httpx.HTTPStatusError):
        return error.response.status_code in FALLBACK_STATUS
    return False


async def _fallback_healthy(base: str) -> bool:
    """A short cached probe, so a dead fallback costs no per-request timeout (SCRUM-266)."""
    now = time.monotonic()
    if _fallback.probe is not None and now - _fallback.probe[0] < FALLBACK_PROBE_TTL_SECONDS:
        return _fallback.probe[1]
    try:
        response = await _client().get(
            f"{base}/v1/forecast",
            params={"latitude": 0, "longitude": 0, "current": "temperature_2m"},
            timeout=FALLBACK_PROBE_TIMEOUT_SECONDS,
        )
        healthy = response.status_code < 500 and response.status_code != 429
    except httpx.HTTPError:
        healthy = False
    _fallback.probe = (time.monotonic(), healthy)
    return healthy


def _remember(provider: str) -> None:
    """Prefer `provider` for the cooldown, and log who served the request without its params."""
    _fallback.preferred = provider
    _fallback.until = time.monotonic() + FALLBACK_COOLDOWN_SECONDS
    logger.info("Open-Meteo: request served by the %s provider", provider)


async def _attempt(
    url: str,
    params: dict[str, Any],
    timeout: float,
    retries: int,
    label: str | None,
) -> Any:
    """One provider's attempt budget: the shared retry loop plus Open-Meteo's own meanings."""
    client = _client()

    def translate(response: httpx.Response) -> BaseException | None:
        if is_coverage_rejection(response):
            return CoverageError(request=response.request)
        if response.status_code == 429:
            return QuotaExceededError(
                "Open-Meteo request limit reached",
                reset_at=quota_reset_at(response),
                request=response.request,
            )
        return None

    return await upstream.fetch_json(
        lambda: client.get(url, params=params, timeout=timeout),
        policy=upstream.RetryPolicy(attempts=retries + 1, timeout=timeout),
        service="Open-Meteo",
        label="GET",
        # One token per upstream attempt, charged to the client that caused it (SCRUM-351).
        spend=rate_limit.spend,
        # One row per attempt, retries included; recording never raises (SCRUM-327).
        on_response=lambda response: open_meteo_usage.record(url, response, label),
        translate=translate,
        delay=retry_delay,
    )


async def get_json(
    url: str,
    params: dict[str, Any],
    timeout: float = OPEN_METEO_TIMEOUT_SECONDS,
    retries: int = OPEN_METEO_RETRIES,
    label: str | None = None,
) -> Any:
    """GET `url` and return the decoded JSON body. Raises httpx.HTTPError on network
    errors and non-2xx responses.

    Every attempt's quota headers are recorded for the usage log (SCRUM-327); `label` names the
    caller, so the log can tell a grid view from a point forecast when both use the same URL.

    One retry policy only (SCRUM-174): the shared loop in `upstream` honours `Retry-After`, so the
    client keeps its default transport retries off rather than stacking a second, invisible policy
    that could multiply upstream attempts. Connection-level failures keep the same budget
    (SCRUM-176) and are retried immediately, which is what the transport used to do. What stays
    Open-Meteo's own is the meaning of two statuses (SCRUM-359): the coverage 400 and a spent
    quota.

    When a fallback is configured (SCRUM-266), a 429 or 503 from one provider is retried once
    against the other, after the cached probe says it is answering. With no fallback set, or with
    both providers failing, this raises exactly what it raised before.
    """
    fallback = _fallback_url(url)
    if fallback is None:
        return await _attempt(url, params, timeout, retries, label)

    prefer_fallback = _fallback.preferred == "fallback" and time.monotonic() < _fallback.until
    order = [fallback, url] if prefer_fallback else [url, fallback]
    first_error: BaseException | None = None
    for candidate in order:
        if candidate == fallback and not await _fallback_healthy(fallback_base_url()):
            logger.warning("Open-Meteo: the fallback is not answering; using the public API")
            continue
        try:
            result = await _attempt(candidate, params, timeout, retries, label)
        except (QuotaExceededError, httpx.HTTPStatusError) as exc:
            if not _switchable(exc):
                raise
            first_error = first_error or exc
            continue
        except httpx.TransportError as exc:
            # A preferred fallback that has just died must not block the public API; a public
            # connection failure keeps today's 502.
            if candidate != fallback:
                raise
            first_error = first_error or exc
            continue
        _remember("fallback" if candidate == fallback else "public")
        return result
    if first_error is None:  # pragma: no cover - the loop returns or records an error first
        raise httpx.HTTPError("Open-Meteo request failed without an error")
    raise first_error
