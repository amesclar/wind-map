"""The Open-Meteo stub behind the Playwright suite (SCRUM-397).

Loaded by path, because `frontend/e2e` is not a package: importing `serve_app.py` instead would
start the app and replace `httpx.AsyncClient.get` for the whole test session.
"""

import importlib.util
import pathlib
from datetime import UTC, datetime, timedelta
from types import ModuleType
from zoneinfo import ZoneInfo

_MODULE_PATH = pathlib.Path(__file__).resolve().parents[2] / "frontend" / "e2e" / "open_meteo_stub.py"


def _load() -> ModuleType:
    spec = importlib.util.spec_from_file_location("e2e_open_meteo_stub", _MODULE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


stub = _load()

# 23:40 UTC: the hour the stub used to be unable to answer, because its only day had ended.
LATE_IN_THE_UTC_DAY = datetime(2026, 12, 1, 23, 40, tzinfo=UTC)


def test_a_forecast_hour_request_gets_its_whole_utc_day():
    """The grid route names the requested hour's day, and that day must come back in full."""
    payload = stub.payload_for(
        {"start_date": "2026-12-02", "end_date": "2026-12-02"},
        now=LATE_IN_THE_UTC_DAY,
    )
    times = payload["hourly"]["time"]
    assert times[0] == "2026-12-02T00:00"
    assert times[-1] == "2026-12-02T23:00"
    assert len(times) == 24


def test_a_forecast_hour_request_can_span_several_days():
    payload = stub.payload_for({"start_date": "2026-12-02", "end_date": "2026-12-03"})
    times = payload["hourly"]["time"]
    assert len(times) == 48
    assert times[24] == "2026-12-03T00:00"


def test_a_rolling_window_reaches_past_the_end_of_the_utc_day():
    """Without dates the series rolls forward from the current hour, so stepping never runs out."""
    payload = stub.payload_for({"forecast_days": 1}, now=LATE_IN_THE_UTC_DAY)
    times = payload["hourly"]["time"]
    assert times[0] == "2026-12-01T23:00"
    assert "2026-12-02T00:00" in times
    assert times[-1] == "2026-12-02T22:00"


def test_a_rolling_window_follows_the_clock_instead_of_a_date_fixed_at_import():
    later = LATE_IN_THE_UTC_DAY + timedelta(days=1, hours=3)
    payload = stub.payload_for({"forecast_days": 1}, now=later)
    assert payload["hourly"]["time"][0] == "2026-12-03T02:00"


def test_a_rolling_window_is_stamped_in_the_requested_timezone():
    """A saved location's forecast hour is looked up by wall clock in its timezone, not by instant."""
    later = datetime(2026, 12, 1, 17, 0, tzinfo=UTC)
    payload = stub.payload_for(
        {"forecast_days": 2, "timezone": "America/Los_Angeles", "latitude": "48.3", "longitude": "-122.4"},
        now=datetime(2026, 11, 30, 16, 44, tzinfo=UTC),
    )
    times = payload["hourly"]["time"]
    assert times[0] == "2026-11-30T08:00"
    assert later.astimezone(ZoneInfo("America/Los_Angeles")).strftime("%Y-%m-%dT%H:00") in times


def test_every_hour_of_the_window_draws_a_different_barb():
    payload = stub.payload_for({"start_date": "2026-12-02", "end_date": "2026-12-02"})
    hourly = payload["hourly"]
    barbs = list(zip(hourly["wind_speed_10m"], hourly["wind_direction_10m"], strict=True))
    assert len(set(barbs)) == len(barbs)


def test_several_points_come_back_as_an_array_and_one_as_an_object():
    several = stub.payload_for({"latitude": "48.1,48.2", "longitude": "-122.1,-122.2"})
    assert isinstance(several, list)
    assert len(several) == 2
    assert isinstance(stub.payload_for({"latitude": "48.1", "longitude": "-122.1"}), dict)
