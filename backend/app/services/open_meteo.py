"""Shared Open-Meteo HTTP client (SCRUM-92), now provided by weather-core (SCRUM-692).

The provider, its retry policy, the quota/coverage meanings and the self-hosted fallback live in
`packages/weather-core`. This module is wind-map's adapter: it supplies the configured URLs and
timeouts, the rate-limit token, the usage log and the environment-driven fallback base, and keeps
the names every caller and test already imports.
"""

import asyncio  # noqa: F401 - tests patch `client.asyncio.sleep`
import os
from datetime import datetime
from typing import Any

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
from backend.app.services import open_meteo_usage, rate_limit
from weather_core.providers import open_meteo as _core
from weather_core.transport.http import client as _client  # noqa: F401 - re-exported for callers and tests
from weather_core.transport.http import close_client, shared_client  # noqa: F401 - re-exported
from weather_core.transport.retry import MAX_RETRY_WAIT_SECONDS, RETRYABLE_STATUS  # noqa: F401 - re-exported

COVERAGE_REASON = _core.COVERAGE_REASON
FALLBACK_STATUS = _core.FALLBACK_STATUS
FALLBACK_PROBE_TIMEOUT_SECONDS = _core.FALLBACK_PROBE_TIMEOUT_SECONDS
FALLBACK_PROBE_TTL_SECONDS = _core.FALLBACK_PROBE_TTL_SECONDS
FALLBACK_COOLDOWN_SECONDS = _core.FALLBACK_COOLDOWN_SECONDS

CoverageError = _core.CoverageError
QuotaExceededError = _core.QuotaExceededError
is_coverage_rejection = _core.is_coverage_rejection
quota_reset_at = _core.quota_reset_at
retry_delay = _core.retry_delay
reset_fallback_state = _core.reset_fallback_state
_fallback = _core._fallback

# The primary URL each configured fallback can serve; geocoding has no self-hosted twin.
_FALLBACK_PATHS = {
    OPEN_METEO_FORECAST_URL: "/v1/forecast",
    OPEN_METEO_ELEVATION_URL: "/v1/elevation",
    OPEN_METEO_MARINE_URL: "/v1/marine",
}


def forecast_params(model: str) -> dict[str, Any]:
    """Parameters every forecast request shares, with wind-map's default and provider-only model."""
    return _core.forecast_params(model, default_model=DEFAULT_MODEL, provider_only=PROVIDER_ONLY_MODELS)


def fallback_base_url() -> str:
    """The configured self-hosted base, or "" when the fallback is off."""
    return open_meteo_config.normalize_base(os.getenv(open_meteo_config.FALLBACK_BASE_URL_VARIABLE), "")


def _fallback_url(url: str) -> str | None:
    """The fallback twin of a primary URL, or None when this URL has no fallback."""
    return _core.fallback_url(url, fallback_base_url(), _FALLBACK_PATHS)


async def _fallback_healthy(base: str) -> bool:
    """The cached health probe; tests patch this name."""
    return await _core.fallback_healthy(base)


async def get_json(
    url: str,
    params: dict[str, Any],
    timeout: float = OPEN_METEO_TIMEOUT_SECONDS,
    retries: int = OPEN_METEO_RETRIES,
    label: str | None = None,
) -> Any:
    """GET `url` and return the decoded JSON body. Raises httpx.HTTPError on network errors and
    non-2xx responses.

    Every attempt's quota headers are recorded for the usage log (SCRUM-327); `label` names the
    caller, so the log can tell a grid view from a point forecast when both use the same URL.

    One retry policy only (SCRUM-174): the shared loop honours `Retry-After`. What stays
    Open-Meteo's own is the meaning of two statuses (SCRUM-359): the coverage 400 and a spent
    quota.

    When a fallback is configured (SCRUM-266), a 429 or 503 from one provider is retried once
    against the other, after the cached probe says it is answering. With no fallback set, or with
    both providers failing, this raises exactly what it raised before.
    """
    fallback_base = fallback_base_url()
    return await _core.get_json(
        url,
        params,
        timeout=timeout,
        retries=retries,
        label=label,
        spend=rate_limit.spend,
        # One row per attempt, retries included; recording never raises (SCRUM-327).
        on_response=lambda response: open_meteo_usage.record(url, response, label),
        fallback_base=fallback_base,
        health_check=_fallback_healthy,
        primary_paths=_FALLBACK_PATHS,
    )


# `quota_reset_at` and `retry_delay` are re-exported above; this alias keeps the quota error's
# reset instant typed for callers that import it from here.
QuotaResetAt = datetime | None
