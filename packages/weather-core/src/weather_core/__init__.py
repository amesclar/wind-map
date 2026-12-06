"""Shared weather plumbing for wind-map and the race planner (SCRUM-692).

An application implements one `Profile` and keeps its routes, response models, database wiring
and domain policy. The package never imports an application module.
"""

from weather_core.client import WeatherClient
from weather_core.profile import Messages, Profile, Timeouts
from weather_core.sync import SyncWeatherClient

__all__ = [
    "Messages",
    "Profile",
    "SyncWeatherClient",
    "Timeouts",
    "WeatherClient",
]
