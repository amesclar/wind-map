"""NOAA NWS NDFD client (SCRUM-106).

Two requests per point: `/points` maps a coordinate to a grid cell, `/gridpoints` returns the
numeric series the parser slices. The mapping is long-lived — a coordinate's grid does not move —
and the forecast itself is cached by the forecast cache for 30 minutes, so a warm hour costs no
upstream call at all.
"""

import logging
import time
from typing import Any

import httpx

from backend.app.config import NWS_BASE_URL, NWS_RETRIES, NWS_TIMEOUT_SECONDS, NWS_USER_AGENT
from backend.app.services import open_meteo, rate_limit, upstream
from backend.app.services.forecast_cache import NwsGridCache
from backend.app.services.upstream import retry_delay

logger = logging.getLogger(__name__)

# NWS asks every client to identify itself (an empty User-Agent is answered with 403) and returns
# 503 when it is overloaded, so the header and the retry are both part of the contract. Measured
# 2026-11-25: 200 with any identified client, 403 with none, 404 outside the US.
RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})


class NwsCoverageError(httpx.HTTPError):
    """The point is outside NDFD coverage: `/points` answered 404. The US only."""


def _coverage(response: httpx.Response) -> BaseException | None:
    """404 on `/points` means the coordinate is outside NDFD coverage, not a broken request."""
    if response.status_code == 404:
        # No coordinates in the message: they come from the request, and CodeQL treats
        # request parameters as private data wherever they are written out.
        return NwsCoverageError("NWS has no grid for this point")
    return None


async def _get_json(url: str) -> Any:
    """GET one api.weather.gov document through the shared pooled client (SCRUM-285).

    Raises NwsCoverageError outside coverage and httpx.HTTPError for anything else. Retries come
    from the shared policy (SCRUM-359) with NWS's own status set and attempt budget: `Retry-After`
    when NWS sends one, else a short jittered backoff, connection-level failures retried too, so one
    upstream wobble does not become a 502 on the map. A client per call used to pay two handshakes
    per forecast and reuse no connection at all.
    """
    headers = {"User-Agent": NWS_USER_AGENT, "Accept": "application/geo+json"}
    client = open_meteo.shared_client()
    return await upstream.fetch_json(
        lambda: client.get(url, headers=headers, timeout=NWS_TIMEOUT_SECONDS),
        policy=upstream.RetryPolicy(attempts=NWS_RETRIES + 1, timeout=NWS_TIMEOUT_SECONDS, retryable=RETRYABLE_STATUS),
        service="NWS",
        label="GET",
        # One token per upstream attempt, charged to the client that caused it (SCRUM-351).
        spend=rate_limit.spend,
        translate=_coverage,
        delay=retry_delay,
    )


async def grid_for(latitude: float, longitude: float) -> tuple[str, int, int]:
    """The forecast office and grid cell for a coordinate, cached in SQLite for good."""
    cache = NwsGridCache(latitude, longitude)
    cached = cache.get()
    if cached is not None:
        return cached

    data = await _get_json(f"{NWS_BASE_URL}/points/{latitude:.4f},{longitude:.4f}")
    properties = data.get("properties") or {}
    office, grid_x, grid_y = properties.get("gridId"), properties.get("gridX"), properties.get("gridY")
    if not office or grid_x is None or grid_y is None:
        # A body without a grid is not a forecast; treat it like a point outside coverage.
        raise NwsCoverageError("NWS /points response carried no grid")

    grid = (str(office), int(grid_x), int(grid_y))
    cache.put(grid, time.time())
    return grid


async def fetch_gridpoints(latitude: float, longitude: float) -> dict[str, Any]:
    """The raw `/gridpoints/{office}/{x},{y}` document for a coordinate."""
    office, grid_x, grid_y = await grid_for(latitude, longitude)
    return await _get_json(f"{NWS_BASE_URL}/gridpoints/{office}/{grid_x},{grid_y}")
