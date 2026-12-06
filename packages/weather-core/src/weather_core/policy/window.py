"""The forecast-hour rule without FastAPI (SCRUM-115, shared since SCRUM-692).

One place decides what `time` values are accepted: an hour-aligned UTC instant from the current
hour to the selected horizon. The package raises `TimeWindowError` with a code and the exact
message; an application's adapter turns that into its own response (wind-map's is a 422 with the
same detail strings).
"""

from datetime import UTC, datetime, timedelta


class TimeWindowError(ValueError):
    """A requested hour the source cannot serve.

    `code` is stable for a caller that wants to branch; `message` is what the app shows.
    """

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def floor_hour(moment: datetime) -> datetime:
    """The top of `moment`'s hour."""
    return moment.replace(minute=0, second=0, microsecond=0)


def validate_hour(
    at: datetime | None,
    *,
    horizon_hours: int,
    horizon_label: str,
    now: datetime | None = None,
) -> datetime | None:
    """`at` as an aware UTC datetime, or `TimeWindowError` when it cannot be served.

    Passing `now` keeps the caller's clock (a test can freeze it); omitting it reads the wall clock.
    """
    if at is None:
        return None
    if at.tzinfo is None:
        raise TimeWindowError(
            "not_aware",
            "time must include a timezone offset, e.g. 2026-11-25T12:00:00Z",
        )
    utc = at.astimezone(UTC)
    if utc.minute or utc.second or utc.microsecond:
        raise TimeWindowError("not_hour_aligned", "time must be hour-aligned")

    current_hour = floor_hour(now or datetime.now(UTC))
    if utc < current_hour:
        raise TimeWindowError(
            "in_the_past",
            "time is in the past; the forecast window starts at the current hour",
        )
    if utc > current_hour + timedelta(hours=horizon_hours):
        raise TimeWindowError(
            "beyond_horizon",
            f"time is beyond the {horizon_label} of {horizon_hours} hours",
        )
    return utc


def hour_key(at: datetime | None) -> str:
    """Cache key for an hour: 'current' for live values, else the UTC hour."""
    return "current" if at is None else at.astimezone(UTC).strftime("%Y-%m-%dT%H:00")
