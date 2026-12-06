"""What a cache means to the weather layer (SCRUM-92, shared since SCRUM-692)."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True)
class CachedForecast:
    """A stored payload and when it was written."""

    payload: dict[str, Any]
    cached_at: float


class ForecastCache(Protocol):
    """The two operations the forecast service needs; a table or a dict can implement them."""

    def get(self, now: float) -> CachedForecast | None: ...

    def put(self, payload: dict[str, Any], now: float) -> None: ...


# An application's factory for a per-request cache instance, when it wants the package to build it.
CacheFactory = Callable[[], ForecastCache]


def is_stale(cached_at: float, run_clock: float | None) -> bool:
    """True when a cached row predates the newest run the source has published (SCRUM-113).

    An unknown clock (a model with no metadata file, or a metadata outage) is never stale: a
    refresh is then served from cache exactly as it was before this gate existed, rather than
    spending calls the server cannot justify.
    """
    return run_clock is not None and cached_at < run_clock
