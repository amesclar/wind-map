"""Pure forecast parsing (SCRUM-92, moved in SCRUM-692)."""

from datetime import UTC, datetime

import pytest

from weather_core.models.samples import WeatherSample
from weather_core.providers.forecast import build_weather_point, parse_forecast


def payload(time: str | None = "2026-11-12T12:15", speed: float = 10.0, gust: float | None = 20.0) -> dict:
    hours = [f"2026-11-{12 + day:02d}T{hour:02d}:00" for day in range(3) for hour in range(24)]
    return {
        "current": {
            "time": time,
            "temperature_2m": 10.0,
            "relative_humidity_2m": 70.0,
            "wind_speed_10m": speed,
            "wind_direction_10m": 250.0,
            "weather_code": 3,
            "wind_gusts_10m": gust,
        },
        "hourly": {
            "time": hours,
            "temperature_2m": [11.0] * len(hours),
            "relative_humidity_2m": [71.0] * len(hours),
            "wind_speed_10m": [15.0] * len(hours),
            "wind_direction_10m": [180.0] * len(hours),
            "weather_code": [1] * len(hours),
            "wind_gusts_10m": [25.0] * len(hours),
        },
    }


def test_slices_start_at_the_current_hour_every_step():
    parsed = parse_forecast(payload())

    assert len(parsed.points) == 16
    assert parsed.points[0] == parsed.current
    assert parsed.points[1].time == "2026-11-12T15:00"
    assert parsed.points[-1].time == "2026-11-14T09:00"


def test_the_shape_can_be_configured_per_application():
    parsed = parse_forecast(payload(), points_count=3, step_hours=6)

    assert [p.time for p in parsed.points] == ["2026-11-12T12:15", "2026-11-12T18:00", "2026-11-13T00:00"]


def test_a_requested_hour_is_the_first_slice():
    at = datetime(2026, 11, 12, 15, tzinfo=UTC)
    parsed = parse_forecast(payload(), at=at, timezone="UTC")

    assert parsed.valid_time == "2026-11-12T15:00"
    assert parsed.current.time == "2026-11-12T15:00"
    assert parsed.points[0] == parsed.current
    assert parsed.current.wind_speed_knots == 15.0


def test_a_requested_hour_the_response_does_not_cover_is_an_error():
    with pytest.raises(ValueError, match="no hourly values"):
        parse_forecast(payload(), at=datetime(2030, 1, 1, tzinfo=UTC), timezone="UTC")


def test_missing_values_stay_missing():
    raw = payload(gust=None)
    del raw["hourly"]["wind_gusts_10m"]
    raw["hourly"]["temperature_2m"] = raw["hourly"]["temperature_2m"][:14]

    parsed = parse_forecast(raw)

    assert parsed.points[1].wind_gust_knots is None
    assert parsed.points[1].temperature_c is None
    assert parsed.points[1].temperature_f is None
    assert parsed.points[1].wind_speed_knots == 15.0


def test_an_empty_response_gives_a_null_current_and_no_slices():
    parsed = parse_forecast({})

    assert parsed.points == []
    assert parsed.current.wind_speed_knots is None
    assert parsed.current.temperature_f is None


def test_build_weather_point_converts_every_unit():
    point = build_weather_point("2026-11-12T12:00", 10.0, 75.0, 10.0, 180.0, 3, 22.0)

    assert isinstance(point, WeatherSample)
    assert point.temperature_f == 50.0
    assert point.wind_speed_kmh == 18.5
    assert point.wind_direction_cardinal == "S"
    assert point.wind_gust_mph == round(22.0 * 1.15078, 1)
    assert point.humidity == 75.0


def test_a_sample_dumps_to_the_applications_response_shape():
    dumped = build_weather_point("t", None, None, None, None, None).model_dump()

    assert dumped["time"] == "t"
    assert dumped["temperature_c"] is None
    assert set(dumped) == set(WeatherSample.__dataclass_fields__)
