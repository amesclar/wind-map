"""The app under test for the Playwright smoke suite (SCRUM-352).

Serves the built frontend (``frontend/dist``) and the real API through uvicorn, with Open-Meteo
replaced by a stub built from ``backend/tests/factories``: the grid and point responses carry both
a ``current`` block and a full UTC day of ``hourly`` values, with the speed rising hour by hour, so
stepping the forecast hour visibly redraws the barbs.

Upstream is stubbed inside this process (``httpx.AsyncClient.get``) rather than on the network, so
the backend still runs its real routing, validation, projection and SQLite cache — the paths the
jsdom suite cannot reach — while no test depends on Open-Meteo being reachable or in a known state.
"""

import os
import pathlib
import sys
import tempfile
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend" / "tests"))

_data_dir = tempfile.mkdtemp(prefix="wind-map-e2e-")
os.environ.setdefault("DATA_DIR", _data_dir)
os.environ.setdefault("DATABASE_PATH", str(pathlib.Path(_data_dir) / "wind_map.db"))
os.environ["STATIC_DIR"] = str(ROOT / "frontend" / "dist")
# A click-through app makes far more requests than the per-minute budget allows (SCRUM-351).
os.environ["RATE_LIMIT_ENABLED"] = "0"
os.environ.pop("CARTO_API_KEY", None)

import httpx  # noqa: E402
import uvicorn  # noqa: E402

PORT = int(os.getenv("E2E_PORT", "5055"))
_DAY = datetime.now(timezone.utc).date().isoformat()


def _series(start: float) -> list[float]:
    """One UTC day of values that rise with the hour, so every hour draws a different barb."""
    return [start + hour * 0.7 for hour in range(24)]


def _point_payload() -> dict:
    return {
        "current": {
            "wind_speed_10m": 12.0,
            "wind_gusts_10m": 20.0,
            "wind_direction_10m": 200.0,
            "temperature_2m": 11.0,
        },
        "hourly": {
            "time": [f"{_DAY}T{hour:02d}:00" for hour in range(24)],
            "wind_speed_10m": _series(6.0),
            "wind_gusts_10m": _series(10.0),
            "wind_direction_10m": [200.0 + hour for hour in range(24)],
            "temperature_2m": [11.0] * 24,
        },
    }


def _point_count(params: dict) -> int:
    latitude = params.get("latitude", params.get("lat", "0"))
    return len(str(latitude).split(","))


async def _stub_get(self, url, params=None, **kwargs):  # noqa: ANN001, ARG001
    params = params or {}
    path = httpx.URL(str(url)).path

    def respond(payload) -> httpx.Response:
        return httpx.Response(200, json=payload, request=httpx.Request("GET", str(url)))

    if path.endswith("/elevation"):
        return respond({"elevation": [0.0] * _point_count(params)})

    if path.endswith("/search"):
        return respond({"results": []})

    count = _point_count(params)
    points = [_point_payload() for _ in range(max(1, count))]
    # Open-Meteo answers a bare object for one point and an array for several.
    return respond(points[0] if len(points) == 1 else points)


httpx.AsyncClient.get = _stub_get

from backend.app.main import app  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
