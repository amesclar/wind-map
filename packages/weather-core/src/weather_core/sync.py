"""A thin synchronous facade over `WeatherClient` (SCRUM-692).

No second policy path: every call runs the same coroutine the async client would, so the sync
caller cannot drift from the async one. Calling it from inside a running loop is a programming
error, not something to paper over with a nested `asyncio.run`.
"""

import asyncio
from typing import Any

from weather_core.client import WeatherClient
from weather_core.models.samples import ParsedForecast


class SyncWeatherClient:
    """`WeatherClient` for an application that has no event loop."""

    def __init__(self, client: WeatherClient | None = None, *, profile=None):
        if client is None:
            if profile is None:
                raise TypeError("SyncWeatherClient needs a WeatherClient or a Profile")
            client = WeatherClient(profile)
        self._client = client

    @staticmethod
    def _run(coroutine):
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coroutine)
        coroutine.close()
        raise RuntimeError("SyncWeatherClient cannot run inside an event loop; use WeatherClient instead")

    def get_json(
        self,
        url: str,
        params: dict[str, Any],
        *,
        timeout: float | None = None,
        retries: int | None = None,
        label: str | None = None,
    ) -> Any:
        return self._run(self._client.get_json(url, params, timeout=timeout, retries=retries, label=label))

    def fetch_forecast(
        self,
        latitude: float,
        longitude: float,
        model: str,
        timezone: str | None = None,
        days: int | None = None,
    ) -> dict[str, Any]:
        return self._run(self._client.fetch_forecast(latitude, longitude, model, timezone=timezone, days=days))

    def forecast(
        self,
        latitude: float,
        longitude: float,
        model: str,
        timezone: str | None = None,
        days: int | None = None,
        at=None,
    ) -> ParsedForecast:
        return self._run(self._client.forecast(latitude, longitude, model, timezone=timezone, days=days, at=at))
