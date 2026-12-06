"""Unit conversions shared by the weather services (SCRUM-92, shared since SCRUM-692).

A missing value stays missing in every unit (SCRUM-225): 0 knots would claim calm.
"""

KNOTS_TO_KMH = 1.852
KNOTS_TO_MPH = 1.15078
KNOTS_TO_MS = 0.514444

CARDINALS = (
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
)


def c_to_f(temp_c: float | None) -> float | None:
    """°C → °F rounded to 1 decimal; a missing temperature stays missing (SCRUM-225)."""
    if temp_c is None:
        return None
    return round(float(temp_c) * 9.0 / 5.0 + 32.0, 1)


def knots_to_units(knots: float | None) -> dict[str, float | None]:
    """Knots → every display unit, rounded to 1 decimal."""
    if knots is None:
        return {"knots": None, "kmh": None, "mph": None, "ms": None}
    k = float(knots)
    return {
        "knots": round(k, 1),
        "kmh": round(k * KNOTS_TO_KMH, 1),
        "mph": round(k * KNOTS_TO_MPH, 1),
        "ms": round(k * KNOTS_TO_MS, 1),
    }


def deg_to_cardinal(deg: float) -> str:
    """Degrees → one of 16 compass points (N, NNE, ... NNW)."""
    return CARDINALS[int((deg + 11.25) / 22.5) % 16]
