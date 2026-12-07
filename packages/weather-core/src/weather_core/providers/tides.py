"""Tide series, its datum and its refined extremes (SCRUM-696).

The two applications read tides from different providers and different datums: wind-map's Marine
sea level is above mean sea level, the race planner's CO-OPS predictions are above MLLW. The
series shape, the three-day window and the parabola-refined extremes are the same, so they live
here; each application supplies the datum its provider reports and carries it on every sample.

The datum is never converted. A height and its datum travel together, and no code here prints one
without the other.
"""

from datetime import UTC, datetime, timedelta

from weather_core.models.marine import TideExtreme, TideHeight
from weather_core.policy.window import hour_key

# The provider's datum, named once (SCRUM-696). Wind-map's Marine series is above MSL; the
# planner's CO-OPS predictions are above MLLW.
MSL_DATUM = "msl"
MLLW_DATUM = "MLLW"


def stamp(moment: datetime) -> str:
    """UTC minute stamp, e.g. `2026-11-25T15:38` (the frontend reads it as UTC)."""
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M")


def parse_stamp(text: str) -> datetime:
    """Read a `stamp` value back as an aware UTC datetime."""
    return datetime.strptime(text, "%Y-%m-%dT%H:%M").replace(tzinfo=UTC)


def window_start(moment: datetime) -> datetime:
    """Midnight UTC of the day before the selected hour."""
    day = moment.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    return day - timedelta(days=1)


def window_hours(moment: datetime) -> list[str]:
    """Cache hours covering the previous, selected and following UTC day."""
    start = window_start(moment)
    return [hour_key(start + timedelta(hours=step)) for step in range(72)]


def derive_extremes(
    samples: list[TideHeight],
    moment: datetime,
    datum: str,
) -> tuple[TideExtreme | None, TideExtreme | None, TideExtreme | None]:
    """Nearest high/low at or before `moment`, and the first two after it.

    A sample above both neighbours is a high and one below both is a low, so a flat or
    single-slope stretch never invents an extreme and the series edges are not extrapolated. Each
    extreme is refined with a three-point parabola, which turns hourly samples into a time to the
    minute and a peak height. `datum` is required and carried on every extreme, so no height can
    be printed without one.
    """
    extremes: list[TideExtreme] = []
    for index in range(1, len(samples) - 1):
        previous, current, following = samples[index - 1], samples[index], samples[index + 1]
        if current.height_m > previous.height_m and current.height_m >= following.height_m:
            extremes.append(_refine(previous, current, following, "high", datum))
        elif current.height_m < previous.height_m and current.height_m <= following.height_m:
            extremes.append(_refine(previous, current, following, "low", datum))

    last = next((extreme for extreme in reversed(extremes) if parse_stamp(extreme.time) <= moment), None)
    upcoming = [extreme for extreme in extremes if parse_stamp(extreme.time) > moment]
    following = upcoming[0] if upcoming else None
    after = upcoming[1] if len(upcoming) > 1 else None
    return last, following, after


def _refine(
    previous: TideHeight,
    current: TideHeight,
    following: TideHeight,
    kind: str,
    datum: str,
) -> TideExtreme:
    """Parabolic refinement of one extreme: time to the minute and a corrected height."""
    denominator = previous.height_m - 2 * current.height_m + following.height_m
    offset_hours = 0.0
    height = current.height_m
    if denominator != 0:
        offset_hours = 0.5 * (previous.height_m - following.height_m) / denominator
        offset_hours = max(-1.0, min(1.0, offset_hours))
        height = current.height_m - 0.25 * (previous.height_m - following.height_m) * offset_hours
    peak = current.moment + timedelta(hours=offset_hours)
    peak = (peak + timedelta(seconds=30)).replace(second=0, microsecond=0)
    return TideExtreme(type=kind, time=stamp(peak), height_m=round(height, 3), datum=datum)
