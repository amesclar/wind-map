"""Pure parsing of Open-Meteo forecast responses (SCRUM-92), now provided by weather-core (SCRUM-692).

The parser, its provider-independent sample and the unit conversions moved to
`packages/weather-core`; wind-map's response model is built from `WeatherSample.model_dump()`, so
the JSON is unchanged.
"""

from weather_core.models.samples import ParsedForecast  # noqa: F401 - re-exported
from weather_core.providers.forecast import (  # noqa: F401 - re-exported
    FORECAST_VARIABLES,
    build_weather_point,
    parse_forecast,
    request_params,
)
