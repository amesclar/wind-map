"""The shared tide window, datum and extremes (SCRUM-696)."""

from datetime import UTC, datetime, timedelta

import pytest

from weather_core.models.marine import TideHeight, TideSample
from weather_core.providers import tides

START = datetime(2026, 11, 25, 12, tzinfo=UTC)


def samples(heights: list[float]) -> list[TideHeight]:
    return [TideHeight(START + timedelta(hours=step), height) for step, height in enumerate(heights)]


def test_a_tide_sample_cannot_be_built_without_its_datum():
    """A height with no datum is not a tide; the model refuses one."""
    with pytest.raises(TypeError):
        TideSample(time="2026-11-25T12:00", height_m=1.2)  # type: ignore[call-arg]


def test_the_two_datums_are_named_once():
    assert tides.MSL_DATUM == "msl"
    assert tides.MLLW_DATUM == "MLLW"
    assert TideSample(time="2026-11-25T12:00", height_m=1.2, datum=tides.MLLW_DATUM).datum == "MLLW"


def test_the_window_is_the_previous_selected_and_following_utc_day():
    hours = tides.window_hours(START)

    assert len(hours) == 72
    assert hours[0] == "2026-11-24T00:00"
    assert hours[-1] == "2026-11-26T23:00"
    assert "2026-11-25T12:00" in hours


def test_a_peak_between_two_hours_is_refined_to_the_minute_and_named_by_its_datum():
    heights = [1.0, 3.0, 2.0]
    last, following, after = tides.derive_extremes(samples(heights), START + timedelta(hours=2), tides.MSL_DATUM)

    assert last is not None
    assert last.type == "high"
    assert last.time == "2026-11-25T13:10"
    assert last.height_m == pytest.approx(3.042, abs=0.001)
    assert last.datum == "msl"
    assert following is None and after is None


def test_a_low_is_found_below_both_neighbours():
    heights = [2.0, 0.5, 1.0]
    last, following, _ = tides.derive_extremes(samples(heights), START, tides.MLLW_DATUM)

    assert last is None
    assert following is not None
    assert following.type == "low"
    assert following.time == "2026-11-25T13:15"
    assert following.height_m == pytest.approx(0.438, abs=0.001)
    assert following.datum == "MLLW"


def test_a_flat_or_single_slope_series_has_no_extremes():
    for heights in ([1.0] * 24, [float(step) for step in range(24)]):
        last, following, after = tides.derive_extremes(samples(heights), START, tides.MSL_DATUM)
        assert (last, following, after) == (None, None, None)


def test_the_nearest_previous_extreme_and_the_two_upcoming_ones_are_returned():
    heights = [0.0, 1.0, 0.0] + [0.0] * 20 + [1.0, 3.0, 1.0] + [0.0] * 20 + [1.0, 3.0, 1.0]
    last, following, after = tides.derive_extremes(samples(heights), START + timedelta(hours=2), tides.MSL_DATUM)

    assert last is not None and last.time == "2026-11-25T13:00"
    assert following is not None and following.time == "2026-11-25T14:30"
    assert following.type == "low"
    assert after is not None and after.time == "2026-11-26T12:00"
    assert after.type == "high"


def test_the_stamp_round_trips_as_utc():
    moment = datetime(2026, 11, 25, 15, 38, tzinfo=UTC)

    assert tides.stamp(moment) == "2026-11-25T15:38"
    assert tides.parse_stamp("2026-11-25T15:38") == moment
