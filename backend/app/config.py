"""Application settings: paths, environment, timeouts and the re-exported catalogue.

The model table lives in `model_catalogue.py` and the map-layer limits in `limits.py`
(SCRUM-367); both are re-exported here so `config` stays the one import site it was.
"""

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
# calls, so a cache hit is free; 120 a minute with a burst of 40 leaves a pan or a forecast-hour
# step well inside the budget while stopping a loop. Sized per address rather than per person
# (SCRUM-298), because a demo room on one Wi-Fi, or phones behind carrier NAT, share one address
# and the SQLite cache absorbs most of what they ask for. Set RATE_LIMIT_ENABLED=0 to switch it off.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "1") != "0"
RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "120"))
RATE_LIMIT_BURST = int(os.getenv("RATE_LIMIT_BURST", "40"))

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


def _non_negative_int(name: str, default: int) -> int:
    """A count from the environment, where zero is meaningful (SCRUM-298)."""
    try:
        value = int(os.getenv(name, ""))
    except ValueError:
        return default
    return value if value >= 0 else default


# Per address, so a demo room on one Wi-Fi or phones behind carrier NAT are not throttled out of
# the feature they came to try (SCRUM-298); the global cap keeps a single address from filling
# Jira.
FEEDBACK_MAX_PER_HOUR = _positive_int("FEEDBACK_MAX_PER_HOUR", 10)  # per client IP
FEEDBACK_GLOBAL_MAX_PER_HOUR = FEEDBACK_MAX_PER_HOUR * 4  # all clients together


def _ip_set(name: str) -> frozenset[str]:
    """Comma-separated literal addresses from the environment; empty when unset."""
    return frozenset(part.strip() for part in os.getenv(name, "").split(",") if part.strip())


# Proxies whose `X-Forwarded-For` may be believed (SCRUM-270). Empty by default on purpose: the
# header is client-supplied, so believing it without knowing the proxy would let a caller pick its
# own rate-limit bucket. A listed peer counts as one trusted hop; prefer TRUSTED_PROXY_HOPS below.
TRUSTED_PROXY_IPS = _ip_set("TRUSTED_PROXY_IPS")

# How many proxies in front of this service append to `X-Forwarded-For` (SCRUM-298). Each proxy adds
# the address it saw at the end, so the client is the entry this many from the right; enumerating
# Cloud Run's front-end ranges is not practical, and the container is only reachable through them.
# Set 1 on Cloud Run. 0 ignores the header unless the peer is named in TRUSTED_PROXY_IPS.
TRUSTED_PROXY_HOPS = _non_negative_int("TRUSTED_PROXY_HOPS", 0)

# Basic Auth throttle (SCRUM-282): failures before the cooldown, and how long it lasts. Settings so a
# demo room can widen them without a code change (SCRUM-298); the defaults protect as before.
AUTH_FAILURE_LIMIT = _positive_int("AUTH_FAILURE_LIMIT", 5)
AUTH_COOLDOWN_SECONDS = _positive_int("AUTH_COOLDOWN_SECONDS", 60)


def feedback_enabled() -> bool:
    """True when every Jira setting needed to file a ticket is present."""
    return bool(JIRA_BASE_URL and JIRA_EMAIL and JIRA_API_TOKEN)


# The model catalogue and the layer limits moved to their own modules (SCRUM-367); they are
# re-exported here so every existing `from backend.app.config import ...` keeps working.
from backend.app.limits import (  # noqa: E402,F401
    COORD_CACHE_PRECISION,
    CURRENT_HORIZON_HOURS,
    GRID_MAX_DIM,
    GRID_REQUEST_MAX_POINTS,
    WAVES_HORIZON_HOURS,
    WAVES_MIN_LAND_TOLERANCE_KM,
    WAVES_POINT_LAND_TOLERANCE_KM,
)
from backend.app.model_catalogue import (  # noqa: E402,F401
    AVAILABLE_MODELS,
    DEFAULT_MODEL,
    DEFAULT_TIMEZONE,
    FORECAST_DAYS,
    FORECAST_POINTS,
    FORECAST_STEP_HOURS,
    MODEL_ALIASES,
    MODEL_AVAILABILITY_CACHE_SECONDS,
    MODEL_AVAILABILITY_IDS,
    MODEL_AVAILABILITY_TIMEOUT_SECONDS,
    MODEL_AVAILABILITY_URL,
    MODEL_IDS,
    MODEL_METADATA,
    NWS_MODEL,
    PROVIDER_ONLY_MODELS,
    model_horizon_days,
    model_horizon_hours,
    model_metadata,
)
