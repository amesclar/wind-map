"""The async weather client (SCRUM-692).

One policy path: the client is a thin composition of the transport, the provider adapter and the
parser, all configured by one `Profile`. `SyncWeatherClient` wraps this same object rather than
reimplementing retries.
"""

from typing import Any

from weather_core.models.samples import ParsedForecast
from weather_core.profile import Profile
from weather_core.providers import open_meteo
from weather_core.providers.forecast import parse_forecast, request_params


def primary_paths(profile: Profile) -> dict[str, str]:
    """The fallback path for each configured provider URL."""
    return {
        profile.forecast_url: "/v1/forecast",
        profile.marine_url: "/v1/marine",
        profile.elevation_url: "/v1/elevation",
    }


class WeatherClient:
    """Weather requests for one application, built from its `Profile`."""

    def __init__(self, profile: Profile):
        self.profile = profile

    async def get_json(
        self,
        url: str,
        params: dict[str, Any],
        *,
        timeout: float | None = None,
        retries: int | None = None,
        label: str | None = None,
    ) -> Any:
        """GET one provider document through the shared retry policy and hooks."""
        profile = self.profile
        return await open_meteo.get_json(
            url,
            params,
            timeout=profile.timeouts.point if timeout is None else timeout,
            retries=profile.retries if retries is None else retries,
            label=label,
            spend=profile.spend,
            on_response=profile.on_response,
            fallback_base=profile.fallback_base_url() if profile.fallback_base_url else "",
            primary_paths=primary_paths(profile),
            quota_message=profile.messages.quota,
        )

    async def fetch_forecast(
        self,
        latitude: float,
        longitude: float,
        model: str,
        timezone: str | None = None,
        days: int | None = None,
    ) -> dict[str, Any]:
        """The raw forecast document (current + hourly), as Open-Meteo returns it."""
        profile = self.profile
        return await self.get_json(
            profile.forecast_url,
            request_params(
                latitude,
                longitude,
                model,
                timezone=timezone or profile.default_timezone,
                days=profile.forecast_days if days is None else days,
                default_model=profile.default_model,
                provider_only=profile.provider_only_models,
            ),
            timeout=profile.timeouts.point,
            label="point",
        )

    async def forecast(
        self,
        latitude: float,
        longitude: float,
        model: str,
        timezone: str | None = None,
        days: int | None = None,
        at=None,
    ) -> ParsedForecast:
        """The parsed forecast: one frame and the slices after it."""
        profile = self.profile
        raw = await self.fetch_forecast(latitude, longitude, model, timezone=timezone, days=days)
        return parse_forecast(
            raw,
            at=at,
            timezone=timezone or profile.default_timezone,
            points_count=profile.forecast_points,
            step_hours=profile.forecast_step_hours,
        )
