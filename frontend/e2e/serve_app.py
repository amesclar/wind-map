"""The app under test for the Playwright smoke suite (SCRUM-352).

Serves the built frontend (``frontend/dist``) and the real API through uvicorn, with Open-Meteo
replaced by a stub built by ``e2e/open_meteo_stub.py``: the grid and point responses carry both a
``current`` block and an ``hourly`` series that covers the hours the request asks for, with the speed
rising hour by hour, so stepping the forecast hour visibly redraws the barbs (SCRUM-397).

Upstream is stubbed inside this process (``httpx.AsyncClient.get``) rather than on the network, so
the backend still runs its real routing, validation, projection and SQLite cache — the paths the
jsdom suite cannot reach — while no test depends on Open-Meteo being reachable or in a known state.
"""

import os
import pathlib
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend" / "tests"))
# Run as a script by `e2e/serve_app.sh`, but keep the stub importable when it is loaded as a module.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

_data_dir = tempfile.mkdtemp(prefix="wind-map-e2e-")
os.environ.setdefault("DATA_DIR", _data_dir)
os.environ.setdefault("DATABASE_PATH", str(pathlib.Path(_data_dir) / "wind_map.db"))
os.environ["STATIC_DIR"] = str(ROOT / "frontend" / "dist")
# A click-through app makes far more requests than the per-minute budget allows (SCRUM-351).
os.environ["RATE_LIMIT_ENABLED"] = "0"
os.environ.pop("CARTO_API_KEY", None)

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from open_meteo_stub import payload_for, point_count  # noqa: E402

PORT = int(os.getenv("E2E_PORT", "5055"))


async def _stub_get(self, url, params=None, **kwargs):  # noqa: ANN001, ARG001
    params = params or {}
    path = httpx.URL(str(url)).path

    def respond(payload) -> httpx.Response:
        return httpx.Response(200, json=payload, request=httpx.Request("GET", str(url)))

    if path.endswith("/elevation"):
        return respond({"elevation": [0.0] * point_count(params)})

    if path.endswith("/search"):
        return respond({"results": []})

    return respond(payload_for(params))


httpx.AsyncClient.get = _stub_get

from backend.app.main import app  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
