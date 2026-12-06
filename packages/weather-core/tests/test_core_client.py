"""The async client and the sync facade (SCRUM-692, requirements 2.2 and 2.3)."""

import asyncio

import pytest

import weather_core.client as client_module
from weather_core import Profile, SyncWeatherClient, WeatherClient
from weather_core.policy.models import ModelCatalogue, ModelMetadata

PROFILE = Profile(
    forecast_url="https://api.open-meteo.com/v1/forecast",
    marine_url="https://marine-api.open-meteo.com/v1/marine",
    elevation_url="https://api.open-meteo.com/v1/elevation",
    catalogue=ModelCatalogue(
        {
            "best_match": ModelMetadata(1, tuple(range(24)), 168),
            "gfs_seamless": ModelMetadata(6, (0, 6, 12, 18), 384),
        },
        default_model="best_match",
    ),
)

PAYLOAD = {
    "current": {
        "time": "2026-11-12T12:15",
        "wind_speed_10m": 10.0,
        "wind_direction_10m": 250.0,
        "temperature_2m": 10.0,
        "weather_code": 1,
    },
    "hourly": {
        "time": [f"2026-11-12T{hour:02d}:00" for hour in range(24)]
        + [f"2026-11-13T{hour:02d}:00" for hour in range(24)]
        + [f"2026-11-14T{hour:02d}:00" for hour in range(24)],
        "wind_speed_10m": [15.0] * 72,
        "wind_direction_10m": [180.0] * 72,
        "temperature_2m": [11.0] * 72,
        "weather_code": [1] * 72,
    },
}


@pytest.fixture
def stub(monkeypatch):
    seen: list[dict] = []

    async def fake_get_json(url, params, **kwargs):
        seen.append({"url": url, "params": params, **kwargs})
        return PAYLOAD

    monkeypatch.setattr(client_module.open_meteo, "get_json", fake_get_json)
    return seen


@pytest.mark.asyncio
async def test_the_client_builds_the_request_from_the_profile(stub):
    parsed = await WeatherClient(PROFILE).forecast(48.78, -121.94, "gfs_seamless")

    call = stub[0]
    assert call["url"] == PROFILE.forecast_url
    assert call["params"]["models"] == "gfs_seamless"
    assert call["params"]["timezone"] == "America/Los_Angeles"
    assert call["params"]["forecast_days"] == 4
    assert call["retries"] == 2
    assert len(parsed.points) == 16
    assert parsed.points[0].wind_speed_knots == 10.0


@pytest.mark.asyncio
async def test_the_client_omits_models_for_the_default_and_provider_only_models(stub):
    await WeatherClient(PROFILE).fetch_forecast(1.0, 2.0, "best_match")

    assert "models" not in stub[0]["params"]


def test_the_sync_facade_runs_the_same_coroutine(stub):
    parsed = SyncWeatherClient(profile=PROFILE).forecast(48.78, -121.94, "best_match")

    assert len(parsed.points) == 16
    assert stub[0]["label"] == "point"


@pytest.mark.asyncio
async def test_the_sync_facade_refuses_to_nest_a_loop():
    with pytest.raises(RuntimeError, match="inside an event loop"):
        SyncWeatherClient(profile=PROFILE).forecast(1.0, 2.0, "best_match")


@pytest.mark.asyncio
async def test_two_clients_do_not_share_state(monkeypatch):
    calls: list[str] = []

    async def fake_get_json(url, params, **kwargs):
        calls.append(url)
        return PAYLOAD

    monkeypatch.setattr(client_module.open_meteo, "get_json", fake_get_json)
    first = WeatherClient(PROFILE)
    second = WeatherClient(PROFILE)

    await asyncio.gather(first.forecast(1.0, 2.0, "best_match"), second.forecast(3.0, 4.0, "best_match"))

    assert calls == [PROFILE.forecast_url, PROFILE.forecast_url]
