"""Per-client rate limits for the endpoints that spend upstream budget (SCRUM-351).

Every proxied endpoint is reachable without credentials and the service runs one instance, so one
client looping a grid request can exhaust the day's Open-Meteo quota or saturate the only process.
The feedback route already had an in-process hourly cap; this generalises its idea into a token
bucket keyed by client address (`net.client_ip` reads the real address behind the Cloud Run proxy).

Tokens are spent where an upstream call is about to be made, not once per HTTP request. A request
the SQLite cache answers never touches upstream, so it never costs a token: panning across a view
the app already cached stays free, while a loop that keeps asking for uncached data is throttled.
The bucket lives in this process, which is enough for the single-instance deployment; a restart
starts every client with a full bucket.
"""

import math
import threading
import time
from contextvars import ContextVar, Token

from backend.app import config

# The routes that fan out to Open-Meteo, NWS or Google Maps. Everything else (saved locations,
# feedback, config, static files) is served locally and is not limited.
LIMITED_PREFIXES = (
    "/api/weather/grid",
    "/api/weather/point",
    "/api/waves",
    "/api/currents",
    "/api/tides",
    "/api/geocode",
    "/api/map",
)

# The client address of the request being served, set by the middleware. Anything outside a
# limited path (a direct service call in a test, a background task) spends nothing.
_CLIENT: ContextVar[str | None] = ContextVar("rate_limit_client", default=None)

# Buckets that have refilled completely carry no history worth keeping; the cap bounds memory when
# many distinct addresses appear (a botnet, a shared proxy).
MAX_TRACKED_CLIENTS = 10_000


class RateLimited(Exception):
    """The client has spent its bucket. `retry_after` is the whole seconds to wait."""

    def __init__(self, retry_after: int):
        super().__init__(f"rate limited; retry after {retry_after}s")
        self.retry_after = retry_after


class TokenBucket:
    """`per_minute` tokens refill continuously, up to `burst` stored for a short flurry."""

    def __init__(self, per_minute: float, burst: float, clock=time.monotonic):
        self.per_minute = max(1.0, float(per_minute))
        self.burst = max(1.0, float(burst))
        self._clock = clock
        self._lock = threading.Lock()
        # key -> (tokens, monotonic time of the last update)
        self._buckets: dict[str, tuple[float, float]] = {}

    def _refilled(self, tokens: float, updated: float, now: float) -> float:
        return min(self.burst, tokens + (now - updated) * self.per_minute / 60.0)

    def try_spend(self, key: str, cost: float = 1.0) -> int | None:
        """Spend `cost`; return None, or the seconds to wait when the bucket is short."""
        now = self._clock()
        with self._lock:
            tokens, updated = self._buckets.get(key, (self.burst, now))
            tokens = self._refilled(tokens, updated, now)
            if tokens < cost:
                self._buckets[key] = (tokens, now)
                return max(1, math.ceil((cost - tokens) * 60.0 / self.per_minute))
            self._buckets[key] = (tokens - cost, now)
            if len(self._buckets) > MAX_TRACKED_CLIENTS:
                self._prune(now)
            return None

    def _prune(self, now: float) -> None:
        full = self.burst
        refilled = [k for k, (tokens, updated) in self._buckets.items() if self._refilled(tokens, updated, now) >= full]
        for key in refilled:
            del self._buckets[key]


_BUCKET = TokenBucket(config.RATE_LIMIT_PER_MINUTE, config.RATE_LIMIT_BURST)


def reset(per_minute: float | None = None, burst: float | None = None) -> None:
    """Replace the process-wide bucket; the tests install a small one, production never calls it."""
    global _BUCKET
    _BUCKET = TokenBucket(
        config.RATE_LIMIT_PER_MINUTE if per_minute is None else per_minute,
        config.RATE_LIMIT_BURST if burst is None else burst,
    )


def applies_to(path: str) -> bool:
    """Whether this request path goes upstream and is therefore limited."""
    return path.startswith(LIMITED_PREFIXES)


def begin(client: str) -> Token[str | None]:
    """Make `client` the address the upstream calls of this request spend on."""
    return _CLIENT.set(client)


def end(token: Token[str | None]) -> None:
    _CLIENT.reset(token)


def spend(cost: float = 1.0) -> None:
    """Charge one upstream call to the current client; raises `RateLimited` when it is over.

    Called from the upstream clients themselves, so a cache hit, which never arrives here, is free.
    """
    client = _CLIENT.get()
    if client is None or not config.RATE_LIMIT_ENABLED:
        return
    wait = _BUCKET.try_spend(client, cost)
    if wait is not None:
        raise RateLimited(wait)
