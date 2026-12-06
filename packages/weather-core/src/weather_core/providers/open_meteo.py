"""Open-Meteo provider adapter (SCRUM-92, shared since SCRUM-692).

All forecast, grid and marine requests go through `get_json`, so timeouts, retries and the model
rule live in one place. Callers handle `httpx.HTTPError`.

The application supplies what is its own: the attempt cost hook (`spend`), the per-reply hook
(`on_response`), the fallback base and the message a spent quota carries. What stays Open-Meteo's
own is the meaning of two statuses (SCRUM-359): the coverage 400 and a spent quota.
"""

import logging
import time
from collections.abc import Awaitable, Callable, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from weather_core.transport import retry as upstream
from weather_core.transport.http import client

logger = logging.getLogger(__name__)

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


class QuotaExceededError(httpx.HTTPError):
    """Open-Meteo is still throttling after every retry (SCRUM-170).

    `reset_at` is the upstream's advertised reset instant when it sent one, so the UI can say when
    data will return instead of only reporting a generic upstream failure.
    """

    def __init__(self, message: str, *, reset_at: datetime | None, request: httpx.Request | None = None):
        super().__init__(message)
        self.request = request
        self.reset_at = reset_at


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


def _header_number(value: str | None) -> float | None:
    """A numeric header value, or None when it is absent or not a number."""
    if not value:
        return None
    try:
        return float(value)
    except ValueError:
        return None


def quota_reset_at(response: httpx.Response, now: datetime | None = None) -> datetime | None:
    """The instant Open-Meteo says the limit resets, from its headers when present."""
    epoch = _header_number(response.headers.get("x-ratelimit-reset"))
    if epoch is not None:
        return datetime.fromtimestamp(epoch, UTC)
    retry_after = _header_number(response.headers.get("retry-after"))
    if retry_after is not None:
        return (now or datetime.now(UTC)) + timedelta(seconds=max(0.0, retry_after))
    return None


def retry_delay(response: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retry `attempt`, from the shared policy.

    This name stays because the Open-Meteo client and its tests refer to it, and because it is the
    seam a test patches.
    """
    return upstream.retry_delay(response, attempt)


def forecast_params(
    model: str,
    *,
    default_model: str = "best_match",
    provider_only: frozenset[str] = frozenset(),
) -> dict[str, Any]:
    """Parameters every forecast request shares: speeds in knots, plus `models` unless the
    upstream should choose (best_match).

    A provider-only model (NDFD in wind-map) has no Open-Meteo id, so the wind grid keeps asking
    for the default rather than failing on a model Open-Meteo does not know (SCRUM-245).
    """
    params: dict[str, Any] = {"wind_speed_unit": "kn"}
    if model and model != default_model and model not in provider_only:
        params["models"] = model
    return params


# Self-hosted fallback (SCRUM-266). The public API stays primary: a 429 or 503 moves the same
# request to the instance at the configured base, and whichever provider answered is tried first
# for a cooldown window, so a throttled minute pays one extra attempt rather than one per request.
# A short cached probe keeps a dead fallback from costing a timeout every time. Only the provider
# is logged, never the request parameters (SCRUM-253).
FALLBACK_STATUS = frozenset({429, 503})
FALLBACK_PROBE_TIMEOUT_SECONDS = 2.0
FALLBACK_PROBE_TTL_SECONDS = 30.0
FALLBACK_COOLDOWN_SECONDS = 300.0

HealthCheck = Callable[[str], Awaitable[bool]]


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


def fallback_url(url: str, base: str, primary_paths: Mapping[str, str]) -> str | None:
    """The fallback twin of a primary URL, or None when there is no fallback for it."""
    if not base:
        return None
    path = primary_paths.get(url)
    return None if path is None else f"{base}{path}"


def _switchable(error: BaseException) -> bool:
    """True when the provider is throttling or unavailable, so the other one should try."""
    if isinstance(error, QuotaExceededError):
        return True  # a 429, translated once its retries are spent
    if isinstance(error, httpx.HTTPStatusError):
        return error.response.status_code in FALLBACK_STATUS
    return False


async def fallback_healthy(base: str) -> bool:
    """A short cached probe, so a dead fallback costs no per-request timeout (SCRUM-266)."""
    now = time.monotonic()
    if _fallback.probe is not None and now - _fallback.probe[0] < FALLBACK_PROBE_TTL_SECONDS:
        return _fallback.probe[1]
    try:
        response = await client().get(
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
    spend: Callable[[], None] | None,
    on_response: Callable[[httpx.Response], None] | None,
    quota_message: str,
) -> Any:
    """One provider's attempt budget: the shared retry loop plus Open-Meteo's own meanings."""
    shared = client()

    def translate(response: httpx.Response) -> BaseException | None:
        if is_coverage_rejection(response):
            return CoverageError(request=response.request)
        if response.status_code == 429:
            return QuotaExceededError(
                quota_message,
                reset_at=quota_reset_at(response),
                request=response.request,
            )
        return None

    return await upstream.fetch_json(
        lambda: shared.get(url, params=params, timeout=timeout),
        policy=upstream.RetryPolicy(attempts=retries + 1, timeout=timeout),
        service="Open-Meteo",
        label="GET",
        spend=spend,
        on_response=on_response,
        translate=translate,
        delay=retry_delay,
    )


async def get_json(
    url: str,
    params: dict[str, Any],
    *,
    timeout: float = 15.0,
    retries: int = 2,
    label: str | None = None,
    spend: Callable[[], None] | None = None,
    on_response: Callable[[httpx.Response], None] | None = None,
    fallback_base: str = "",
    health_check: HealthCheck | None = None,
    primary_paths: Mapping[str, str] | None = None,
    quota_message: str = "Open-Meteo request limit reached",
) -> Any:
    """GET `url` and return the decoded JSON body. Raises httpx.HTTPError on network errors and
    non-2xx responses.

    `spend` and `on_response` are the application's hooks: one token per upstream attempt, and one
    call per reply (retries included) for its usage log. `label` names the caller, so the log can
    tell a grid view from a point forecast when both use the same URL.

    One retry policy only (SCRUM-174): the shared loop honours `Retry-After`, and connection-level
    failures keep the same budget (SCRUM-176) and are retried immediately.

    When a fallback is configured (SCRUM-266), a 429 or 503 from one provider is retried once
    against the other, after the cached probe says it is answering. With no fallback set, or with
    both providers failing, this raises exactly what it raised before.
    """
    fallback = fallback_url(url, fallback_base, primary_paths or {})
    if fallback is None:
        return await _attempt(url, params, timeout, retries, label, spend, on_response, quota_message)

    prefer_fallback = _fallback.preferred == "fallback" and time.monotonic() < _fallback.until
    order = [fallback, url] if prefer_fallback else [url, fallback]
    check = health_check or fallback_healthy
    first_error: BaseException | None = None
    for candidate in order:
        if candidate == fallback and not await check(fallback_base):
            logger.warning("Open-Meteo: the fallback is not answering; using the public API")
            continue
        try:
            result = await _attempt(candidate, params, timeout, retries, label, spend, on_response, quota_message)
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
