"""Provider-independent sample models."""

from weather_core.models.marine import CurrentVector, TideExtreme, TideHeight, TideSample, WaveSample, WaveValue
from weather_core.models.samples import ParsedForecast, WeatherSample

__all__ = [
    "CurrentVector",
    "ParsedForecast",
    "TideExtreme",
    "TideHeight",
    "TideSample",
    "WaveSample",
    "WaveValue",
    "WeatherSample",
]
