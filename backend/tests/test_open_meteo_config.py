"""SCRUM-264: configurable Open-Meteo hosts and provider timeouts."""

import pytest

from backend.app import open_meteo_config as settings
from backend.app.config import (
    MODEL_AVAILABILITY_URL,
    OPEN_METEO_ELEVATION_URL,
    OPEN_METEO_FORECAST_URL,
    OPEN_METEO_GRID_TIMEOUT_SECONDS,
    OPEN_METEO_MARINE_URL,
    OPEN_METEO_TIMEOUT_SECONDS,
)

TODAYS_URLS = {
    "base": "https://api.open-meteo.com",
    "marine_base": "https://marine-api.open-meteo.com",
    "forecast": "https://api.open-meteo.com/v1/forecast",
    "elevation": "https://api.open-meteo.com/v1/elevation",
    "model_availability": "https://api.open-meteo.com/data/{model}/static/meta.json",
    "marine": "https://marine-api.open-meteo.com/v1/marine",
    "geocoding": "https://geocoding-api.open-meteo.com/v1/search",
}


@pytest.fixture(autouse=True)
def _no_configured_hosts(monkeypatch):
    """The suite must see today's hosts unless a test sets a variable on purpose."""
    for name in (
        settings.BASE_URL_VARIABLE,
        settings.MARINE_BASE_URL_VARIABLE,
        settings.GEOCODING_URL_VARIABLE,
    ):
        monkeypatch.delenv(name, raising=False)


def test_defaults_are_todays_public_hosts():
    assert settings.open_meteo_urls() == TODAYS_URLS


def test_the_app_constants_are_todays_urls():
    """No variable set is the acceptance case: behaviour is exactly as before."""
    assert OPEN_METEO_FORECAST_URL == "https://api.open-meteo.com/v1/forecast"
    assert OPEN_METEO_ELEVATION_URL == "https://api.open-meteo.com/v1/elevation"
    assert OPEN_METEO_MARINE_URL == "https://marine-api.open-meteo.com/v1/marine"
    assert MODEL_AVAILABILITY_URL == "https://api.open-meteo.com/data/{model}/static/meta.json"
    assert MODEL_AVAILABILITY_URL.format(model="gfs_seamless") == (
        "https://api.open-meteo.com/data/gfs_seamless/static/meta.json"
    )


def test_a_self_hosted_base_moves_forecast_elevation_and_metadata():
    urls = settings.open_meteo_urls("http://10.8.0.2:8080/", "http://10.8.0.3:8080")

    assert urls["base"] == "http://10.8.0.2:8080"  # the trailing slash is not doubled
    assert urls["forecast"] == "http://10.8.0.2:8080/v1/forecast"
    assert urls["elevation"] == "http://10.8.0.2:8080/v1/elevation"
    assert urls["model_availability"] == "http://10.8.0.2:8080/data/{model}/static/meta.json"
    assert urls["marine"] == "http://10.8.0.3:8080/v1/marine"


def test_geocoding_stays_separate(monkeypatch):
    """The self-hosted image has no geocoding API, so its URL cannot follow the forecast base."""
    monkeypatch.setenv(settings.GEOCODING_URL_VARIABLE, "http://geocode.internal/v1/search")

    urls = settings.open_meteo_urls("http://10.8.0.2:8080")

    assert urls["geocoding"] == "http://geocode.internal/v1/search"
    assert "geocode.internal" not in urls["forecast"]


def test_the_environment_sets_the_bases(monkeypatch):
    monkeypatch.setenv(settings.BASE_URL_VARIABLE, "https://open-meteo.internal")
    monkeypatch.setenv(settings.MARINE_BASE_URL_VARIABLE, "https://marine.internal")

    urls = settings.open_meteo_urls()

    assert urls["forecast"] == "https://open-meteo.internal/v1/forecast"
    assert urls["marine"] == "https://marine.internal/v1/marine"


def test_a_blank_base_falls_back_to_the_default(monkeypatch):
    monkeypatch.setenv(settings.BASE_URL_VARIABLE, "   ")

    assert settings.open_meteo_urls()["forecast"] == "https://api.open-meteo.com/v1/forecast"


def test_timeout_defaults_are_todays():
    assert OPEN_METEO_TIMEOUT_SECONDS == 15.0
    assert OPEN_METEO_GRID_TIMEOUT_SECONDS == 20.0


@pytest.mark.parametrize("value", ["", "abc", "0", "-5"])
def test_an_invalid_or_non_positive_timeout_keeps_the_default(value):
    assert settings.timeout_seconds("OPEN_METEO_TIMEOUT_SECONDS", 15.0) == 15.0
    assert settings.positive_float(value, 15.0) == 15.0


def test_a_timeout_override_is_used(monkeypatch):
    monkeypatch.setenv("OPEN_METEO_GRID_TIMEOUT_SECONDS", "45")

    assert settings.timeout_seconds("OPEN_METEO_GRID_TIMEOUT_SECONDS", 20.0) == 45.0
