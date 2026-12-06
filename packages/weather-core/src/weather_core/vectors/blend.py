"""Vector blending for weather quantities (SCRUM-692).

A speed and a heading are not linear: averaging two of them across a grid edge or a time step
turns a north wind and a south wind into a calm one. The helpers convert to eastward/northward
components first, blend or average those, and convert back.

`heading_degrees` is the direction of travel, clockwise from north, which is what a current's
`direction_deg` means in wind-map. A wind's meteorological direction is where it comes from; a
caller converting one adds 180° at the edge.
"""

import math
from collections.abc import Sequence


def heading_components(speed: float, heading_degrees: float) -> tuple[float, float]:
    """(eastward, northward) components of a speed along `heading_degrees`."""
    radians = math.radians(heading_degrees)
    return speed * math.sin(radians), speed * math.cos(radians)


def heading_and_speed(eastward: float, northward: float) -> tuple[float, float]:
    """Speed and heading (degrees clockwise from north) of a component pair."""
    speed = math.hypot(eastward, northward)
    if speed == 0:
        return 0.0, 0.0
    return speed, math.degrees(math.atan2(eastward, northward)) % 360


def blend(vectors: Sequence[tuple[float, float]]) -> tuple[float, float]:
    """Component-wise mean of (eastward, northward) pairs; (0, 0) for an empty sequence."""
    if not vectors:
        return 0.0, 0.0
    return (
        sum(eastward for eastward, _ in vectors) / len(vectors),
        sum(northward for _, northward in vectors) / len(vectors),
    )
