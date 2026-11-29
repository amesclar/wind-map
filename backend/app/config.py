"""Application configuration settings."""

import os
import re
from pathlib import Path

# Paths
DATA_DIR = Path(os.getenv("DATA_DIR", "/app/data" if Path("/app/data").exists() else "./data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_PATH = Path(os.getenv("DATABASE_PATH", DATA_DIR / "wind_map.db"))

STATIC_DIR = Path(os.getenv("STATIC_DIR", "/app/static" if Path("/app/static").exists() else "./frontend/dist"))

# App version (SCRUM-91): single source of truth is the VERSION file in the project root
# (/app/VERSION in the container). Keep it equal to the release tag without the "v".
VERSION_FILE = Path(__file__).resolve().parents[2] / "VERSION"


def read_app_version(path: Path = VERSION_FILE) -> str:
    try:
        return path.read_text(encoding="utf-8").strip() or "0.0.0"
    except OSError:
        return "0.0.0"


# Build metadata (SCRUM-159): the short commit hash shown with the version. The image gets it as
# the GIT_SHA build arg (`scripts/rebuild-container.sh`), so a source build without a repo can
# still report which commit it came from. VERSION itself stays plain semver.
GIT_SHA_PATTERN = re.compile(r"[0-9a-f]{4,40}", re.IGNORECASE)


def read_git_sha(value: str | None = None) -> str:
    """Short commit hash from GIT_SHA, or "" when the build has none or it is malformed."""
    sha = (os.getenv("GIT_SHA", "") if value is None else value).strip()
    return sha if GIT_SHA_PATTERN.fullmatch(sha) else ""


def compose_version(version: str, sha: str) -> str:
    """`X.Y.Z-<hash>`, or plain `X.Y.Z` when there is no usable commit hash (SCRUM-159)."""
    base, hash_value = version.strip(), sha.strip()
    return f"{base}-{hash_value}" if GIT_SHA_PATTERN.fullmatch(hash_value) else base


APP_VERSION = compose_version(read_app_version(), read_git_sha())

# Cache settings
CACHE_TTL_SECONDS = int(os.getenv("CACHE_TTL_SECONDS", "1800"))  # 30 minutes


def parse_cors_origins(value: str | None) -> list[str]:
    """Comma-separated list of allowed cross-origin hosts. Empty means same-origin only."""
    return [o.strip() for o in (value or "").split(",") if o.strip()]


# CORS (SCRUM-92): the app serves its own frontend, and `npm run dev` proxies /api through
# Vite, so cross-origin access is off by default. Set CORS_ORIGINS to enable it,
# e.g. CORS_ORIGINS=http://localhost:5173
CORS_ORIGINS = parse_cors_origins(os.getenv("CORS_ORIGINS"))

# Access control (SCRUM-134): the public Cloud Run deployment is protected by one shared password.
# Unset or empty disables authentication, which keeps local development, `docker run` and the
# test suite open. The value comes from Secret Manager on Cloud Run, never from the image.
APP_PASSWORD = os.getenv("APP_PASSWORD", "").strip()

# SQLite replication (SCRUM-134, SCRUM-350): set on Cloud Run, unset locally. The readiness
# endpoint reports whether the replica is configured for this instance.
LITESTREAM_BUCKET = os.getenv("LITESTREAM_BUCKET", "").strip()

# Per-client limits for the endpoints that go upstream (SCRUM-351). Tokens are spent on upstream
# calls, so a cache hit is free; 60 a minute with a burst of 20 leaves a pan or a forecast-hour
# step well inside the budget while stopping a loop. Set RATE_LIMIT_ENABLED=0 to switch it off.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "1") != "0"
RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "60"))
RATE_LIMIT_BURST = int(os.getenv("RATE_LIMIT_BURST", "20"))

# Default seeded location
DEFAULT_LOCATION = {
    "name": "Oak Harbor, WA",
    "latitude": 48.2939,
    "longitude": -122.6064,
    "admin1": "Washington",
    "country": "United States",
}

# External API endpoints
OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
# Ocean currents live on their own host (SCRUM-96).
OPEN_METEO_MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"
# Land/water test for current cells (SCRUM-238): the Marine land mask is coarser than the chart,
# so a cell it calls sea can sit on a narrow island. Elevation puts the chevron back on water.
OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
# A current cell whose centre is above this elevation is land, not water (SCRUM-238).
LAND_ELEVATION_THRESHOLD_M = 0.5

# NOAA NWS NDFD (SCRUM-245 spike prototype, built for real in SCRUM-106): a second provider for
# saved-location and ad-hoc point forecasts. It cannot serve the wind grid — one request per
# point — so the grid, the gradient and the currents stay on Open-Meteo.
NWS_BASE_URL = "https://api.weather.gov"
NWS_MODEL = "nws_ndfd"
NWS_TIMEOUT_SECONDS = 15.0
# Same attempt budget as the Open-Meteo client (SCRUM-106): one retry pair covers a 503 blip.
NWS_RETRIES = 2
# NWS asks every client to identify itself and answers 403 to an empty User-Agent (measured
# 2026-11-25), so one is always sent. Set NWS_USER_AGENT to an app name plus a contact address;
# the default names the app and links the repository, which is the contact NOAA gets when nobody
# configured one (the startup log says so).
NWS_DEFAULT_USER_AGENT = "wind-map (+https://github.com/amesclar/wind-map)"


def nws_user_agent(value: str | None = None) -> str:
    """The User-Agent for api.weather.gov: NWS_USER_AGENT when set, else the default."""
    agent = (os.getenv("NWS_USER_AGENT", "") if value is None else value).strip()
    return agent or NWS_DEFAULT_USER_AGENT


def nws_user_agent_is_custom() -> bool:
    """True when NWS_USER_AGENT was set, so the startup log can stay quiet (SCRUM-255)."""
    return bool(os.getenv("NWS_USER_AGENT", "").strip())


NWS_USER_AGENT = nws_user_agent()
# Models served by a provider other than Open-Meteo. The wind grid asks Open-Meteo for its default
# instead of sending an id Open-Meteo does not know.
PROVIDER_ONLY_MODELS = frozenset({NWS_MODEL})

# Open-Meteo HTTP client (SCRUM-92: one place for timeouts and retries)
OPEN_METEO_TIMEOUT_SECONDS = 15.0  # single-point forecast
OPEN_METEO_GRID_TIMEOUT_SECONDS = 20.0  # batched grid request (up to 400 points)
OPEN_METEO_MARINE_TIMEOUT_SECONDS = 20.0  # batched marine request (same grid size)
OPEN_METEO_ELEVATION_TIMEOUT_SECONDS = 8.0  # batched elevation lookup for a grid's cells
OPEN_METEO_GEOCODING_TIMEOUT_SECONDS = 5.0  # interactive search box
OPEN_METEO_RETRIES = 2  # connection retries for forecast requests
OPEN_METEO_GEOCODING_RETRIES = 0  # don't make the search box wait on retries

# Open-Meteo usage log (SCRUM-327). The free API is charged in weighted calls, roughly one per grid
# point, and every response reports its own charge in X-RateLimit-Cost, so the log stores the
# upstream's number instead of recomputing the weight formula. The free allowance is 10,000/day,
# 5,000/hour and 600/minute (open-meteo.com/en/terms); the daily figure is what the free-versus-paid
# decision turns on, because the daily cap is what empties the map.
OPEN_METEO_DAILY_CALL_LIMIT = 10_000
OPEN_METEO_USAGE_RETENTION_DAYS = 90
OPEN_METEO_USAGE_FLUSH_SECONDS = 30.0
OPEN_METEO_USAGE_FLUSH_ROWS = 100
OPEN_METEO_USAGE_WARN_FRACTION = 0.8
OPEN_METEO_USAGE_HISTORY_DAYS = 14

# Map Settings
CARTO_API_KEY = os.getenv("CARTO_API_KEY", "").strip()
GCP_MAP_KEY = os.getenv("GCP_MAP_KEY", "").strip()
GOOGLE_MAPS_SESSION_CACHE_TTL_SECONDS = 13 * 24 * 3600  # 13 days (Google tokens valid for 14)
GOOGLE_MAPS_CREATE_SESSION_URL = "https://tile.googleapis.com/v1/createSession"

# Supported weather models
AVAILABLE_MODELS = [
    {"id": "best_match", "name": "Open-Meteo (Best Match)"},
    {"id": "ecmwf_ifs", "name": "ECMWF IFS HRES 9 km"},
    {"id": "ecmwf_aifs025_single", "name": "ECMWF AIFS (AI)"},
    {"id": "gfs_seamless", "name": "NOAA GFS Seamless"},
    {"id": "ncep_rrfs_north_america", "name": "RRFS (North America)"},
    {"id": "gem_seamless", "name": "CMC GEM Seamless"},
    {"id": "icon_seamless", "name": "DWD ICON Seamless"},
    {"id": NWS_MODEL, "name": "NOAA NWS NDFD"},
]
MODEL_IDS = frozenset(m["id"] for m in AVAILABLE_MODELS)
# Retired model ids are answered as their replacement for one release (SCRUM-226), so a cached
# frontend that still sends `ecmwf_ifs04` gets ECMWF values instead of a 422.
MODEL_ALIASES: dict[str, str] = {"ecmwf_ifs04": "ecmwf_ifs"}
DEFAULT_MODEL = "best_match"  # Open-Meteo picks the best model; no `models` param is sent
DEFAULT_TIMEZONE = "America/Los_Angeles"  # Pacific, per requirements

# Forecast shape: 16 slices every 3 hours = 48 hours, starting at the current hour.
FORECAST_POINTS = 16
FORECAST_STEP_HOURS = 3
# Hourly data starts at local midnight, so the last slice can be up to
# 23 + (16 - 1) * 3 = 68 hours in; 4 days (96 hours) covers that with a margin.
FORECAST_DAYS = 4
if not 23 + (FORECAST_POINTS - 1) * FORECAST_STEP_HOURS < FORECAST_DAYS * 24:
    raise ValueError("FORECAST_DAYS too small for FORECAST_POINTS and FORECAST_STEP_HOURS")

# Per-model forecast metadata (SCRUM-115). The UI shows the update cadence, the time horizon and
# the derived run times, and `/api/weather/grid?time=` only accepts hours inside the selected
# model's horizon. This table is the single source of truth since the static model guide was
# removed (SCRUM-232); each entry names the Open-Meteo doc page its cadence and horizon come from.
# Horizons are capped at Open-Meteo's 16-day maximum.
MODEL_METADATA: dict[str, dict[str, object]] = {
    # Composite: Open-Meteo's documented 7-day default (https://open-meteo.com/en/docs).
    "best_match": {"update_hours": 1, "update_cycles_utc": list(range(24)), "horizon_hours": 168},
    # https://open-meteo.com/en/docs/ecmwf-api — IFS HRES 9 km, 6-hourly, 15 days.
    "ecmwf_ifs": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 360},
    # https://open-meteo.com/en/docs/ecmwf-api — AIFS 0.25° (SCRUM-227): 6-hourly cycles and
    # natively 6-hourly steps, which Open-Meteo interpolates to hourly; no wind gusts at all.
    "ecmwf_aifs025_single": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 360},
    # https://open-meteo.com/en/docs/gfs-api — GFS, 6-hourly, 16 days.
    "gfs_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 384},
    # https://open-meteo.com/en/docs/gfs-api — NOAA RRFS North America (SCRUM-231), NOAA's
    # successor to HRRR/NAM: 13 km, hourly values on 6-hourly cycles, documented 84 h. The last
    # hours can still be null until the next cycle publishes (measured 79 h on 2026-11-26), and
    # the grid only covers North America (SCRUM-229); the label says so.
    "ncep_rrfs_north_america": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 84},
    # https://open-meteo.com/en/docs/gem-api — seamless blend (SCRUM-228) of the 12-hourly global
    # GEM with the 6-hourly regional RDPS and HRDPS runs; Open-Meteo caps the API at 10 days.
    "gem_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 240},
    # https://open-meteo.com/en/docs/dwd-api — ICON global, 6-hourly, 7.5 days.
    "icon_seamless": {"update_hours": 6, "update_cycles_utc": [0, 6, 12, 18], "horizon_hours": 180},
    # NDFD grids are re-issued hourly (measured `updateTime` 19:51 UTC at SEW, 19:15 UTC at KEY on
    # 2026-11-25) rather than on fixed cycles, and reach 7.5 to 8 days; 7 days is safe for every
    # office and covers the app's 48-hour window twice over (SCRUM-245).
    "nws_ndfd": {"update_hours": 1, "update_cycles_utc": list(range(24)), "horizon_hours": 168},
}
if set(MODEL_METADATA) != MODEL_IDS:
    raise ValueError("MODEL_METADATA must describe every entry in AVAILABLE_MODELS")


# Model publication times (SCRUM-256). `MODEL_METADATA` gives the cycle boundary, which is when a
# run starts, not when Open-Meteo finishes publishing it (measured 3 to 8 hours later). Each model's
# `meta.json` is the only place the publication time is exposed. Only models with one upstream run
# are listed: `best_match` and the seamless blends are composites with no file, and GEM's metadata
# has been frozen since 2026-05-26 even though its forecast still updates, so those keep the cycle.
MODEL_AVAILABILITY_URL = "https://api.open-meteo.com/data/{model}/static/meta.json"
MODEL_AVAILABILITY_IDS: dict[str, str] = {
    "gfs_seamless": "ncep_gfs025",
    "ecmwf_ifs": "ecmwf_ifs025",
    "ecmwf_aifs025_single": "ecmwf_aifs025_single",
    # The global ICON run, deliberately not EU/D2: the refinements publish sooner but cover Europe
    # only, so the global run is the clock that never enables a refresh early elsewhere.
    "icon_seamless": "dwd_icon",
}
if not set(MODEL_AVAILABILITY_IDS) <= MODEL_IDS:
    raise ValueError("MODEL_AVAILABILITY_IDS names a model that is not selectable")
MODEL_AVAILABILITY_TIMEOUT_SECONDS = 3.0  # a freshness hint must never delay anything
MODEL_AVAILABILITY_CACHE_SECONDS = 600  # ten minutes, failures included


def model_metadata(model: str) -> dict[str, object]:
    """Metadata for `model`; unknown ids fall back to the default model's entry."""
    return MODEL_METADATA.get(model, MODEL_METADATA[DEFAULT_MODEL])


def model_horizon_hours(model: str) -> int:
    return int(model_metadata(model)["horizon_hours"])


def model_horizon_days(model: str) -> int:
    """Whole days needed to cover the model's horizon (Open-Meteo caps a request at 16)."""
    return min(16, -(-model_horizon_hours(model) // 24))


# Cache keys round coordinates to 2 decimals (~1.1 km), for point and grid caches.
COORD_CACHE_PRECISION = 2

# Wind grid limits (per axis) to prevent runaway requests. Open-Meteo charges one call per point
# against 600 per minute (SCRUM-194), so 20 x 20 = 400 points leaves 200 for a pan inside the same
# window; the previous 30 x 30 = 900 could never fit and always ended in a quota 503.
GRID_MAX_DIM = 20

# Open-Meteo answers 414 Request-URI Too Large to a URL holding hundreds of coordinates (SCRUM-192),
# so a view is fetched in chunks of at most this many points (~3.3 KB per request).
GRID_REQUEST_MAX_POINTS = 150

# Ocean currents (SCRUM-96): MeteoFrance SMOC via Open-Meteo Marine covers 10 days hourly,
# which is the layer's horizon regardless of the selected weather model.
CURRENT_HORIZON_HOURS = 240

# Ocean waves (SCRUM-233): the Marine API's wave fields cover the same 10 days hourly, again
# independent of the selected weather model. An inland request is snapped to the nearest sea
# cell, so a value farther than half the grid spacing from the requested point is treated as
# no waves; a single point has no spacing, so it uses a fixed tolerance. The floor keeps a very
# fine grid from discarding coastal cells that the coarse wave models legitimately answer with.
WAVES_HORIZON_HOURS = 240
WAVES_POINT_LAND_TOLERANCE_KM = 5.0
WAVES_MIN_LAND_TOLERANCE_KM = 3.0

# A new location within this many degrees (~500 m) of a saved one is treated as the same.
DUPLICATE_LOCATION_RADIUS_DEG = 0.005

# In-app feedback (SCRUM-179): POST /api/feedback files a Jira issue through one service account.
# The feature is on only when the base URL, email and API token are all set; the credentials come
# from the environment or a secret store and are never returned by the API or logged.
JIRA_BASE_URL = os.getenv("JIRA_BASE_URL", "").strip().rstrip("/")
JIRA_EMAIL = os.getenv("JIRA_EMAIL", "").strip()
JIRA_API_TOKEN = os.getenv("JIRA_API_TOKEN", "").strip()
JIRA_FEEDBACK_PROJECT = os.getenv("JIRA_FEEDBACK_PROJECT", "").strip() or "SCRUM"
JIRA_TIMEOUT_SECONDS = 10.0
FEEDBACK_LABEL = "in-app-feedback"
FEEDBACK_MAX_BODY_BYTES = 1_000_000  # 1 MB, the JSON body kept for one release

# Feedback attachments (SCRUM-219): one multipart request that must stay well below Cloud Run's
# 32 MiB HTTP/1 limit, so the platform never rejects it before the app can answer with a reason.
FEEDBACK_MAX_FILES = 3
FEEDBACK_MAX_FILE_BYTES = 4 * 1024 * 1024  # 4 MiB each
FEEDBACK_MAX_FILES_BYTES = 12 * 1024 * 1024  # 12 MiB in total
FEEDBACK_MAX_REQUEST_BYTES = int(12.5 * 1024 * 1024)  # files plus 0.5 MiB of text and boundaries
JIRA_ATTACHMENT_TIMEOUT_SECONDS = 60.0


def validate_feedback_limits(request_bytes: int = FEEDBACK_MAX_REQUEST_BYTES) -> None:
    """Refuse a feedback cap that leaves under 4 MiB of headroom below Cloud Run's 32 MiB."""
    if request_bytes >= 28 * 1024 * 1024:
        raise ValueError("FEEDBACK_MAX_REQUEST_BYTES must stay below 28 MiB (Cloud Run allows 32 MiB)")


validate_feedback_limits()


def _positive_int(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, ""))
    except ValueError:
        return default
    return value if value > 0 else default


FEEDBACK_MAX_PER_HOUR = _positive_int("FEEDBACK_MAX_PER_HOUR", 5)  # per client IP
FEEDBACK_GLOBAL_MAX_PER_HOUR = FEEDBACK_MAX_PER_HOUR * 4  # all clients together


def _ip_set(name: str) -> frozenset[str]:
    """Comma-separated literal addresses from the environment; empty when unset."""
    return frozenset(part.strip() for part in os.getenv(name, "").split(",") if part.strip())


# Proxies whose `X-Forwarded-For` may be believed (SCRUM-270). Empty by default on purpose: the
# header is client-supplied, so believing it without knowing the proxy would let a caller pick its
# own rate-limit bucket. Behind Cloud Run, set it to the proxy addresses the platform uses.
TRUSTED_PROXY_IPS = _ip_set("TRUSTED_PROXY_IPS")


def feedback_enabled() -> bool:
    """True when every Jira setting needed to file a ticket is present."""
    return bool(JIRA_BASE_URL and JIRA_EMAIL and JIRA_API_TOKEN)
