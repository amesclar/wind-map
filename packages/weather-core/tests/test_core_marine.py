"""The shared marine parsers and the all-zero wave policy (SCRUM-696)."""

from datetime import UTC, datetime

import pytest

from weather_core.models.marine import CurrentVector, WaveValue
from weather_core.providers import marine

CELL = (47.9, -125.5)


def test_a_current_value_carries_the_cell_it_came_from():
    value = marine.current_value({"ocean_current_velocity": 1.5, "ocean_current_direction": 220}, CELL)

    assert value == CurrentVector(latitude=47.9, longitude=-125.5, velocity_knots=1.5, direction_deg=220.0)


@pytest.mark.parametrize("missing", ["ocean_current_velocity", "ocean_current_direction", "both"])
def test_a_current_with_a_missing_component_is_no_value(missing):
    block = {"ocean_current_velocity": 1.5, "ocean_current_direction": 220}
    if missing == "both":
        block = {}
    else:
        del block[missing]

    assert marine.current_value(block, CELL) is None


def test_hourly_currents_read_the_requested_index_and_stop_at_the_series_end():
    hourly = {"ocean_current_velocity": [0.5, 1.0], "ocean_current_direction": [10, 20]}

    assert marine.current_hour_value(hourly, 1, CELL).velocity_knots == 1.0
    assert marine.current_hour_value(hourly, 2, CELL) is None


def test_a_wave_value_needs_height_direction_and_period():
    value = marine.wave_value({"wave_height": 1.2, "wave_direction": 200, "wave_period": 8.4}, CELL)

    assert value == WaveValue(
        latitude=47.9,
        longitude=-125.5,
        height_m=1.2,
        direction_deg=200.0,
        period_s=8.4,
    )
    assert marine.wave_value({"wave_height": 1.2, "wave_direction": 200}, CELL) is None


def test_hourly_waves_skip_a_hour_with_a_missing_height():
    hourly = {
        "wave_height": [None, 1.0],
        "wave_direction": [180, 190],
        "wave_period": [8, 9],
    }

    assert marine.wave_hour_value(hourly, 0, CELL) is None
    assert marine.wave_hour_value(hourly, 1, CELL).direction_deg == 190.0


def payload(**heights) -> dict:
    return {
        "hourly": {
            "time": ["2026-11-25T10:00", "2026-11-25T11:00", "2026-11-25T12:00"],
            "wave_height": heights.get("height", [0.4, None, 1.25]),
            "wave_period": heights.get("period", [7.04, None, 8.46]),
            "wave_direction": heights.get("direction", [359.9, None, 45.06]),
        }
    }


def test_the_wave_parser_skips_missing_hours_and_rounds_the_values():
    samples = marine.parse_wave_series(payload())

    assert [sample.time for sample in samples] == [
        datetime(2026, 11, 25, 10, tzinfo=UTC),
        datetime(2026, 11, 25, 12, tzinfo=UTC),
    ]
    assert samples[0].height_m == 0.4
    assert samples[0].period_s == 7.0
    assert samples[0].direction_deg == 359.9
    assert samples[1].direction_deg == 45.1


def test_the_wave_parser_raises_only_when_no_hour_is_usable():
    with pytest.raises(ValueError, match="no usable hours"):
        marine.parse_wave_series({"hourly": {"time": [], "wave_height": []}})
    with pytest.raises(ValueError, match="no usable hours"):
        marine.parse_wave_series(payload(height=[None, None, None]))
    with pytest.raises(ValueError, match="not a timestamp"):
        marine.parse_wave_series({"hourly": {"time": ["not a time"], "wave_height": [1.0]}})


def test_an_all_zero_series_is_a_land_warning_not_a_parser_refusal():
    """The policy is separate from the parser, so a calm cell and a land cell differ."""
    samples = marine.parse_wave_series(payload(height=[0.0, 0.0, 0.0]))

    assert len(samples) == 3
    assert marine.wave_series_warning(samples) == marine.WAVE_LAND_WARNING


def test_a_series_with_any_sea_stays_calm_without_a_land_warning():
    samples = marine.parse_wave_series(payload(height=[0.0, 0.0, 0.1]))

    assert marine.wave_series_warning(samples) is None
    assert marine.wave_series_warning(()) is None


def test_distance_is_the_great_circle_in_kilometres():
    assert marine.distance_km(47.0, -125.0, 48.0, -125.0) == pytest.approx(111.2, abs=0.2)
    assert marine.distance_km(47.9, -125.5, 47.9, -125.5) == 0.0


def test_a_value_snapped_farther_than_the_tolerance_is_dropped():
    values = [
        WaveValue(latitude=47.708, longitude=-122.375, height_m=1.0, direction_deg=180, period_s=8),
        WaveValue(latitude=47.9, longitude=-125.5, height_m=1.0, direction_deg=180, period_s=8),
        None,
    ]
    points = [(47.6, -122.2), (47.9, -125.5), (47.9, -125.5)]

    assert marine.drop_snapped(values, points, 5.0) == [None, values[1], None]


def test_a_value_whose_cell_is_land_is_dropped():
    values = [
        CurrentVector(latitude=48.375, longitude=-122.625, velocity_knots=1.0, direction_deg=20),
        CurrentVector(latitude=47.9, longitude=-125.5, velocity_knots=1.0, direction_deg=20),
        None,
    ]

    assert marine.drop_land(values, lambda lat, lon: lat > 48.3) == [None, values[1], None]
