"""Marine and tide values, independent of any provider or response model (SCRUM-696).

The cell-carrying values match wind-map's `CurrentValue` and `WaveValue` field for field, so its
cache and response JSON do not move. `TideSample` requires a datum: a height without one is not a
tide, and neither application may print one.
"""

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class CurrentVector:
    """One current value and the Marine model cell it came from (SCRUM-238)."""

    latitude: float
    longitude: float
    velocity_knots: float
    direction_deg: float


@dataclass(frozen=True)
class CurrentSample:
    """One hourly current prediction: the direction it sets towards, and its drift (SCRUM-716)."""

    time: datetime
    set_deg: float
    drift_knots: float


@dataclass(frozen=True)
class WaveValue:
    """One wave value and the Marine model cell it came from (SCRUM-263)."""

    latitude: float
    longitude: float
    height_m: float
    direction_deg: float
    period_s: float


@dataclass(frozen=True)
class WaveSample:
    """One hour of a parsed wave series: height, period and where the waves come from."""

    time: datetime
    height_m: float
    period_s: float | None
    direction_deg: float | None


@dataclass(frozen=True)
class TideHeight:
    """One hourly sea-level sample, before it is assigned a datum."""

    moment: datetime
    height_m: float


@dataclass(frozen=True)
class TideSample:
    """One tide reading. `datum` is required, so no height can be printed without one."""

    time: str
    height_m: float
    datum: str


@dataclass(frozen=True)
class TideExtreme:
    """A refined high or low tide, with the datum the height is above."""

    type: str
    time: str
    height_m: float
    datum: str
