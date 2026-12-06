"""Validation of a requested forecast hour (SCRUM-115), now shared through weather-core (SCRUM-692).

The rule and its messages live in `weather_core.policy.window`; this module is the FastAPI adapter
that turns a `TimeWindowError` into the 422 with today's exact detail strings. `datetime` stays a
module global because a test freezes it here.
"""

from datetime import UTC, datetime

from fastapi import HTTPException

from backend.app.config import CURRENT_HORIZON_HOURS, WAVES_HORIZON_HOURS, model_horizon_hours
from weather_core.policy.window import TimeWindowError, hour_key, validate_hour  # noqa: F401 - re-exported


def _validate_hour(
    at: datetime | None,
    horizon_hours: int,
    horizon_label: str,
    now: datetime | None = None,
) -> datetime | None:
    """Shared rule: an hour-aligned UTC instant from the current hour to `horizon_hours`."""
    try:
        return validate_hour(
            at,
            horizon_hours=horizon_hours,
            horizon_label=horizon_label,
            now=now or datetime.now(UTC),
        )
    except TimeWindowError as exc:
        raise HTTPException(status_code=422, detail=exc.message) from exc


def validate_forecast_time(
    at: datetime | None,
    model: str,
    now: datetime | None = None,
) -> datetime | None:
    """Return `at` as an aware UTC datetime, or raise 422 when it cannot be served."""
    return _validate_hour(at, model_horizon_hours(model), f"{model} forecast horizon", now)


def validate_current_time(
    at: datetime | None,
    now: datetime | None = None,
) -> datetime | None:
    """Currents have their own 10-day horizon, independent of the selected weather model."""
    return _validate_hour(at, CURRENT_HORIZON_HOURS, "ocean current horizon", now)


def validate_wave_time(
    at: datetime | None,
    now: datetime | None = None,
) -> datetime | None:
    """Waves have their own 10-day horizon, independent of the selected weather model (SCRUM-233)."""
    return _validate_hour(at, WAVES_HORIZON_HOURS, "ocean wave horizon", now)
