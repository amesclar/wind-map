"""The one seam an application implements (SCRUM-692).

Base URLs, timeouts, the model catalogue, the per-app messages and the optional callbacks all live
here. Nothing else in an application is required for the package to work.
"""

from collections.abc import Callable
from dataclasses import dataclass, field

import httpx

from weather_core.cache.protocol import CacheFactory
from weather_core.policy.models import ModelCatalogue


@dataclass(frozen=True)
class Timeouts:
    """Seconds each kind of request may take."""

    point: float = 15.0
    grid: float = 20.0
    marine: float = 20.0
    elevation: float = 8.0
    geocoding: float = 5.0


@dataclass(frozen=True)
class Messages:
    """The strings an application shows for the two provider-level failures.

    The defaults are wind-map's, so its responses keep their exact wording (SCRUM-692 D1). The
    planner can pass its own.
    """

    quota: str = "Open-Meteo request limit reached"
    coverage: str = "No data is available for this location"


@dataclass(frozen=True)
class Profile:
    """Everything the package needs to talk to a provider for one application."""

    forecast_url: str
    marine_url: str
    elevation_url: str
    catalogue: ModelCatalogue
    geocoding_url: str | None = None
    model_availability_url: str | None = None
    timeouts: Timeouts = field(default_factory=Timeouts)
    retries: int = 2
    messages: Messages = field(default_factory=Messages)
    default_model: str = "best_match"
    provider_only_models: frozenset[str] = frozenset()
    forecast_days: int = 4
    forecast_points: int = 16
    forecast_step_hours: int = 3
    default_timezone: str = "America/Los_Angeles"
    # A callable so the fallback base is read when a request is made, as wind-map's environment is.
    fallback_base_url: Callable[[], str] | None = None
    # One token per upstream attempt, charged to whoever caused it.
    spend: Callable[[], None] | None = None
    # One call per reply, retries included; the application's usage log or recorder.
    on_response: Callable[[httpx.Response], None] | None = None
    # The application's cache factory, when it wants the package to own a cache instance.
    cache: CacheFactory | None = None
