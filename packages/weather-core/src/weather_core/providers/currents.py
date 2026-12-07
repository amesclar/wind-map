"""CO-OPS harmonic-current predictions, read once for both applications (SCRUM-716).

NOAA CO-OPS publishes one hourly prediction per station and depth bin. `Velocity_Major` is signed
along the station's published flood axis: positive floods towards `meanFloodDir`, negative ebbs
towards `meanEbbDir`. The sign is the direction, so a prediction is a set and a drift rather than
a speed with a guessed heading. The recorded payloads carry no instantaneous `Direction` field.

Which stations to ask, their depth bins, the radius around the point and the blend of two stations
stay with each application: they are the app's policy, not the provider's. This module owns the
request and the payload.
"""

import math
from datetime import UTC, date, datetime

from weather_core.models.marine import CurrentSample

COOPS_URL = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"


def current_params(station: str, bin: int, start: date, end: date, *, application: str) -> dict[str, object]:
    """The datagetter query for one station's hourly predictions, in GMT and knots."""
    return {
        "product": "currents_predictions",
        "application": application,
        "begin_date": f"{start:%Y%m%d}",
        "end_date": f"{end:%Y%m%d}",
        "station": station,
        "time_zone": "gmt",
        "units": "english",
        "interval": 60,
        "bin": bin,
        "format": "json",
    }


def parse_currents(payload: object, station: str) -> tuple[CurrentSample, ...]:
    """Read CO-OPS current predictions into sets and drifts, skipping unusable hours.

    The sign of `Velocity_Major` picks the station's published mean flood direction when it is
    positive and its mean ebb direction when it is negative; `abs` is the drift. An hour with no
    velocity, or with no published axis for its sign, is skipped. A payload with no usable hour is
    refused by name, so the caller can say which station answered nothing.
    """
    predictions = _object(_object(payload, "the current response").get("current_predictions"), "cp")
    records = _list(predictions.get("cp"), f"the current predictions for {station}")
    samples: list[CurrentSample] = []
    for record in records:
        entry = _object(record, f"a current prediction at {station}")
        velocity, flood, ebb = (
            entry.get("Velocity_Major"),
            entry.get("meanFloodDir"),
            entry.get("meanEbbDir"),
        )
        if velocity in (None, "") or flood is None or ebb is None:
            continue
        drift = _number(velocity, f"the current at {station} {entry.get('Time')}")
        samples.append(
            CurrentSample(
                time=_utc(_text(entry.get("Time"), "a current time")),
                set_deg=(_number(flood, "meanFloodDir") if drift >= 0 else _number(ebb, "meanEbbDir")) % 360.0,
                drift_knots=round(abs(drift), 2),
            )
        )
    if not samples:
        raise ValueError(f"the current response for {station} has no usable hours")
    return tuple(samples)


def _object(value: object, what: str) -> dict[str, object]:
    """A JSON object, or a refusal naming what was not one."""
    if not isinstance(value, dict):
        raise ValueError(f"{what} is not an object")
    return {str(key): item for key, item in value.items()}


def _list(value: object, what: str) -> list[object]:
    """A JSON list, or a refusal naming what was not one."""
    if not isinstance(value, list):
        raise ValueError(f"{what} is not a list")
    return value


def _number(value: object, what: str) -> float:
    """A finite JSON number, or a number written as text, or a refusal naming the value."""
    if isinstance(value, str):
        try:
            number = float(value)
        except ValueError as error:
            raise ValueError(f"{what} is not a number: {value}") from error
    elif isinstance(value, bool) or not isinstance(value, int | float):
        raise ValueError(f"{what} is not a number: {value}")
    else:
        number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{what} is not finite: {value}")
    return number


def _text(value: object, what: str) -> str:
    """A JSON string, or a refusal naming what was not one."""
    if not isinstance(value, str):
        raise ValueError(f"{what} is not text: {value}")
    return value


def _utc(text: str) -> datetime:
    """Read a source timestamp as UTC; both services are asked for GMT."""
    try:
        return datetime.fromisoformat(text.replace(" ", "T")).replace(tzinfo=UTC)
    except ValueError as error:
        raise ValueError(f"{text} is not a timestamp") from error
