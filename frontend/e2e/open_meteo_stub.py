"""Open-Meteo payloads for the app under test (SCRUM-352, SCRUM-397).

The hourly window follows the request, never a date fixed at import: a forecast-hour grid request
names its UTC days (`start_date`/`end_date`) and gets all of them, and every other request gets a
rolling window of `forecast_days` hours from the current hour. A fixed "today" window ran out at
23:00 UTC, so stepping the forecast asked for tomorrow's day, the stub answered with today's hours
and the grid route failed the request instead of redrawing (SCRUM-397).

Values rise with the hour of the day, so every hour draws a different barb and the redraw is
observable. The module has no import side effects, so `backend/tests/test_e2e_stub.py` can build
payloads without starting the app or replacing `httpx.AsyncClient.get`.
"""

from datetime import UTC, datetime, timedelta, tzinfo
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

HOURS_PER_DAY = 24
BASE_SPEED = 6.0
SPEED_STEP = 0.7


def hour_stamp(moment: datetime) -> str:
    """Open-Meteo's hourly stamp, e.g. `2026-12-02T13:00`."""
    return moment.strftime("%Y-%m-%dT%H:00")


def _midnight(value: object) -> datetime:
    """A `start_date`/`end_date` request parameter as a UTC midnight."""
    return datetime.fromisoformat(str(value)).replace(tzinfo=UTC)


def _zone(params: dict) -> tzinfo:
    """The wall clock the request asked for: Open-Meteo stamps the hourly series in it."""
    try:
        return ZoneInfo(str(params.get("timezone") or "UTC"))
    except (ZoneInfoNotFoundError, ValueError):
        return UTC


def hourly_window(params: dict, now: datetime | None = None) -> list[datetime]:
    """The hours a response covers, in the request's timezone.

    A forecast-hour grid request asks for one or more whole UTC days, so those are returned in full;
    anything else (the `current` block, a point forecast with `forecast_days`) rolls forward from
    the current hour, which keeps the following hours available whatever the clock says. Those
    stamps are wall-clock times in the requested timezone, because the point parser looks its hour
    up by name (`at.astimezone(timezone)`), not by instant.
    """
    start, end = params.get("start_date"), params.get("end_date")
    if start and end:
        first, last = _midnight(start), _midnight(end)
        days = max(0, (last - first).days) + 1
        return [first + timedelta(hours=hour) for hour in range(HOURS_PER_DAY * days)]

    moment = (now or datetime.now(UTC)).astimezone(_zone(params)).replace(minute=0, second=0, microsecond=0)
    days = int(params.get("forecast_days") or 1)
    return [moment + timedelta(hours=hour) for hour in range(HOURS_PER_DAY * days)]


def hourly_payload(params: dict, now: datetime | None = None) -> dict:
    """The `hourly` block: one value per hour of the window, distinct hour to hour."""
    times = hourly_window(params, now)
    return {
        "time": [hour_stamp(moment) for moment in times],
        "wind_speed_10m": [BASE_SPEED + moment.hour * SPEED_STEP for moment in times],
        "wind_gusts_10m": [BASE_SPEED + 4.0 + moment.hour * SPEED_STEP for moment in times],
        "wind_direction_10m": [200.0 + moment.hour for moment in times],
        "temperature_2m": [11.0] * len(times),
    }


def point_payload(params: dict, now: datetime | None = None) -> dict:
    """One point's response: a `current` block plus an `hourly` series the parser can anchor in."""
    return {
        "current": {
            "wind_speed_10m": 12.0,
            "wind_gusts_10m": 20.0,
            "wind_direction_10m": 200.0,
            "temperature_2m": 11.0,
        },
        "hourly": hourly_payload(params, now),
    }


def point_count(params: dict) -> int:
    """How many coordinates a request names: Open-Meteo takes comma-separated arrays."""
    latitude = params.get("latitude", params.get("lat", "0"))
    return len(str(latitude).split(","))


def payload_for(params: dict, now: datetime | None = None) -> dict | list[dict]:
    """The body for a data request: a plain object for one point, an array for several."""
    points = [point_payload(params, now) for _ in range(max(1, point_count(params)))]
    return points[0] if len(points) == 1 else points
