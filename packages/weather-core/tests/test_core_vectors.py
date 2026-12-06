"""Vector maths and unit conversions (SCRUM-692)."""

import math

import pytest

from weather_core.vectors.blend import blend, heading_and_speed, heading_components
from weather_core.vectors.units import c_to_f, deg_to_cardinal, knots_to_units


def test_components_and_heading_round_trip():
    eastward, northward = heading_components(10.0, 90.0)
    assert eastward == pytest.approx(10.0)
    assert northward == pytest.approx(0.0, abs=1e-9)

    speed, heading = heading_and_speed(10.0, 0.0)
    assert (speed, heading) == (10.0, 90.0)

    speed, heading = heading_and_speed(*heading_components(12.0, 225.0))
    assert speed == pytest.approx(12.0)
    assert heading == pytest.approx(225.0)


def test_calm_has_no_heading():
    assert heading_and_speed(0.0, 0.0) == (0.0, 0.0)


def test_opposite_flows_cancel_instead_of_averaging_their_speeds():
    north = heading_components(10.0, 0.0)
    south = heading_components(10.0, 180.0)

    eastward, northward = blend([north, south])

    assert eastward == pytest.approx(0.0, abs=1e-9)
    assert northward == pytest.approx(0.0, abs=1e-9)
    assert blend([]) == (0.0, 0.0)


def test_a_blend_of_equal_flows_keeps_the_speed():
    speed, heading = heading_and_speed(*blend([heading_components(8.0, 45.0)] * 3))

    assert speed == pytest.approx(8.0)
    assert heading == pytest.approx(45.0)


@pytest.mark.parametrize("c, f", [(0, 32.0), (100, 212.0), (12.3, 54.1), (-40, -40.0), (None, None)])
def test_c_to_f(c, f):
    assert c_to_f(c) == f


def test_knots_to_units_keeps_a_missing_speed_missing():
    assert knots_to_units(10) == {"knots": 10.0, "kmh": 18.5, "mph": 11.5, "ms": 5.1}
    assert knots_to_units(None) == {"knots": None, "kmh": None, "mph": None, "ms": None}


@pytest.mark.parametrize(
    "deg, cardinal",
    [(0, "N"), (11.24, "N"), (11.25, "NNE"), (90, "E"), (225, "SW"), (348.75, "N"), (360, "N")],
)
def test_deg_to_cardinal(deg, cardinal):
    assert deg_to_cardinal(deg) == cardinal


def test_a_component_pair_is_a_right_triangle():
    eastward, northward = heading_components(13.0, 300.0)

    assert math.hypot(eastward, northward) == pytest.approx(13.0)
