"""One forecast slice, independent of any provider or response model (SCRUM-692).

The shape matches wind-map's `WeatherForecastPoint` field for field, so its response JSON does not
move. `model_dump()` lets an application validate the sample with its own response model.
"""

from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class WeatherSample:
    """One forecast slice. A missing value stays None: 0 kn would claim calm (SCRUM-225)."""

    time: str
    temperature_c: float | None
    temperature_f: float | None
    wind_speed_knots: float | None
    wind_speed_kmh: float | None
    wind_speed_mph: float | None
    wind_speed_ms: float | None
    wind_gust_knots: float | None
    wind_gust_kmh: float | None
    wind_gust_mph: float | None
    wind_gust_ms: float | None
    wind_direction_deg: float | None
    wind_direction_cardinal: str | None
    humidity: float | None = None
    weather_code: int = 0

    def model_dump(self) -> dict[str, Any]:
        """The sample as a plain dict, for an application's response model."""
        return asdict(self)


@dataclass(frozen=True)
class ParsedForecast:
    """The current frame, the slices after it, and the hour they describe (SCRUM-115)."""

    current: WeatherSample
    points: list[WeatherSample]
    # Hour `current` describes when one was requested; None means live values.
    valid_time: str | None = None
