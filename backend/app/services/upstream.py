"""One retry policy for every upstream client (SCRUM-359).

Before this module each client carried its own attempt loop, or none: Open-Meteo retried a 429 with
backoff, NWS had a copy of the same loop with its own status set, and Jira, Google Map Tiles and the
geocoder each made a single attempt. The user saw the difference — a transient upstream blip cost a
wind grid one request and the geocoder the whole search.

This module owns the parts that were duplicated: the attempt budget, the timeout, which statuses are
worth another try, the wait between tries (honouring `Retry-After`, otherwise exponential with
jitter so a burst of grid requests does not retry in lockstep), and one log line per failed attempt.
What stays with each caller is its own semantics: the headers it sends, what a 404 or a 429 *means*
(`translate`), whether an attempt costs a rate-limit token (`spend`), and whether the response is
worth logging for quota accounting (`on_response`).

A request that is not safe to replay passes `attempts=1`: a Jira issue create is the example, since a
retried POST could file the same feedback twice.
"""

import asyncio
import logging
import random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

logger = logging.getLogger(__name__)

# 429 and the gateway/overload statuses: the upstream is asking for another try, not reporting that
# the request was wrong. Every 4xx stays out, so a malformed request fails on its first attempt.
RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
BASE_DELAY_SECONDS = 0.5
MAX_RETRY_WAIT_SECONDS = 5.0

# A failed attempt as its caller sees it: a coverage miss, a spent quota, a missing document.
Translate = Callable[[httpx.Response], BaseException | None]


@dataclass(frozen=True)
class RetryPolicy:
    """How one client talks to its upstream: total attempts, timeout, and the wait between them."""

    attempts: int = 3
    timeout: float = 10.0
    retryable: frozenset[int] = RETRYABLE_STATUS
    base_delay: float = BASE_DELAY_SECONDS
    max_delay: float = MAX_RETRY_WAIT_SECONDS
    # Half-to-full jitter by default: the wind grid asks for many hours at once, and without it a
    # throttled burst would come back in a burst too.
    jitter: bool = True


def retry_delay(
    response: httpx.Response,
    attempt: int,
    *,
    base_delay: float = BASE_DELAY_SECONDS,
    max_delay: float = MAX_RETRY_WAIT_SECONDS,
    jitter: bool = True,
) -> float:
    """Seconds to wait before attempt `attempt` + 1.

    An upstream that says `Retry-After` is obeyed exactly (capped, so a 429 asking for an hour does
    not hold a request open). Without it the wait doubles per attempt, jittered between half and the
    full value so concurrent callers spread out.
    """
    header = response.headers.get("retry-after")
    if header:
        try:
            return min(max_delay, max(0.0, float(header)))
        except ValueError:
            pass
    delay = min(max_delay, base_delay * (2**attempt))
    if jitter and delay > 0:
        return random.uniform(delay / 2, delay)  # noqa: S311 - retry jitter, not a secret
    return delay


async def fetch(
    send: Callable[[], Awaitable[httpx.Response]],
    *,
    policy: RetryPolicy,
    service: str,
    label: str = "request",
    spend: Callable[[], None] | None = None,
    on_response: Callable[[httpx.Response], None] | None = None,
    translate: Translate | None = None,
    delay: Callable[[httpx.Response, int], float] | None = None,
    raise_for_status: bool = True,
) -> httpx.Response:
    """Make the request `send` describes under `policy` and return its response.

    `send` is a zero-argument coroutine so each caller keeps its own verb, client and encoding —
    and so a test can still put its fake in place of the client method. `spend` is called once per
    attempt (rate limiting is charged to the caller that caused it), `on_response` once per reply,
    retries included. `translate` turns a status this service treats specially into the exception
    its callers expect, and is consulted only once the retries are spent, so a 429 becomes a quota
    error only when nothing is going to be retried. `delay` overrides the shared wait calculation;
    it exists for callers whose tests inject a zero delay.
    """
    started = time.monotonic()
    for attempt in range(policy.attempts):
        if spend is not None:
            spend()
        try:
            response = await send()
        except httpx.TransportError as exc:
            logger.warning(
                "%s: %s failed after %.0f ms (%s, attempt %d of %d)",
                service,
                label,
                (time.monotonic() - started) * 1000,
                type(exc).__name__,
                attempt + 1,
                policy.attempts,
            )
            # A connection-level failure is retried without waiting: no reply arrived, so there is
            # no Retry-After to honour and the wait would only add latency to a blip.
            if attempt + 1 >= policy.attempts:
                raise
            continue

        if on_response is not None:
            on_response(response)

        if response.status_code in policy.retryable and attempt + 1 < policy.attempts:
            if delay is not None:
                wait = delay(response, attempt)
            else:
                wait = retry_delay(
                    response,
                    attempt,
                    base_delay=policy.base_delay,
                    max_delay=policy.max_delay,
                    jitter=policy.jitter,
                )
            logger.warning(
                "%s: %s answered %s after %.0f ms; retrying in %.1f s (attempt %d of %d)",
                service,
                label,
                response.status_code,
                (time.monotonic() - started) * 1000,
                wait,
                attempt + 1,
                policy.attempts,
            )
            await asyncio.sleep(wait)
            continue

        if translate is not None:
            error = translate(response)
            if error is not None:
                logger.warning(
                    "%s: %s failed with %s after %.0f ms",
                    service,
                    label,
                    response.status_code,
                    (time.monotonic() - started) * 1000,
                )
                raise error

        if raise_for_status:
            try:
                response.raise_for_status()
            except httpx.HTTPStatusError:
                logger.warning(
                    "%s: %s failed with %s after %.0f ms",
                    service,
                    label,
                    response.status_code,
                    (time.monotonic() - started) * 1000,
                )
                raise
        return response

    raise AssertionError("unreachable: the attempt loop always returns or raises")


async def fetch_json(
    send: Callable[[], Awaitable[httpx.Response]],
    *,
    policy: RetryPolicy,
    service: str,
    label: str = "request",
    spend: Callable[[], None] | None = None,
    on_response: Callable[[httpx.Response], None] | None = None,
    translate: Translate | None = None,
    delay: Callable[[httpx.Response, int], float] | None = None,
) -> Any:
    """`fetch`, then the decoded body. A malformed body is an upstream failure, not a bug here."""
    response = await fetch(
        send,
        policy=policy,
        service=service,
        label=label,
        spend=spend,
        on_response=on_response,
        translate=translate,
        delay=delay,
    )
    try:
        return response.json()
    except ValueError as exc:
        logger.warning("%s: %s returned invalid JSON", service, label)
        raise httpx.DecodingError(f"{service} returned invalid JSON", request=response.request) from exc
