# Wind Map 🌬️🗺️

A standalone, minimalist dark-mode application that displays live weather forecasts and meteorological wind barbs on an interactive map.

Built with **FastAPI (Python 3.14)** on the backend and **React + Vite + Leaflet + TailwindCSS** on the frontend, packaged in a self-contained multi-stage Docker container.

![Wind Map showing wind barbs and the wind colour gradient over Puget Sound](docs/screenshot.png)

*Wind grid barbs, temperature-coloured barbs, the wind colour gradient and the forecast time selector, at 06:00 PST.*

---

## Features

- **Six Base Maps:** Leaflet draws over CARTO Dark Matter by default, and Map Settings offers six bases: CARTO (`carto_dark`, the default), OSM Dark, OSM Light, NOAA's vector paper chart (`paper_chart`, above zoom 12 and south of 49.6° N), Open Waters Seamap (vector aids and depth shading through MapLibre, loaded only when chosen) and Google Satellite hybrid (offered only when the server has `GCP_MAP_KEY`). The navbar's Map button shows the selected base's short name, and each row's circle-i explains its coverage, credits and export limits. The two OpenStreetMap bases are an opt-in because their terms allow current-view viewing only, so the time-lapsed (Range) export is disabled on them; Google's terms forbid exporting its imagery at all, so the export control is disabled on Satellite.
- **Nautical Overlays:** an OpenSeaMap seamark layer (buoys, beacons, lights, harbour marks) above the base tiles and under the wind layers, hidden on the paper chart where NOAA already draws its own aids; and CHS NONNA depth shading at 0.7 over British Columbia, where the NOAA chart has no coverage. Both are off by default, both say *Not for navigation*, and an export credits them only while they are on.
- **Meteorological Wind Barbs:** Custom SVG markers displaying wind direction and speed feathers (calm circles, 5kt half-barbs, 10kt full-barbs, 50kt pennants) with temperature-based color coding.
- **Wind Grid Overlay:** A continuous grid of wind barbs covering the entire visible viewport, drawn and temperature-colored the same way as the saved-location barbs. Speed is shown by the number of barbs (5 kt half barb, 10 kt full barb, 50 kt pennant; calm is a circle). Grid density targets one barb per ~80px and auto-adjusts on pan/zoom. Toggled via Map Settings (default: on).
- **Wind Color Gradient:** A smooth color field for wind speed drawn under the barbs, from the same grid fetch the barbs use, with bilinear interpolation and the legend's exact color stops (0 kt purple → 5 blue → 10 green → 15 yellow → 20 orange → 25 red → 40/45 dark red → 50+ gray). A full-width legend above the map attribution labels the scale in your speed unit, and barbs gain a dark halo so their temperature colors stay readable. Toggled separately from the barbs in Map Settings (default: off).
- **Water Currents:** A grid of chevrons over the water, pointing where the surface current flows and coloured by speed — light (under 0.5 kt), moderate (0.5–1.5 kt), strong (1.5–3 kt) and extreme (3 kt and above). A chevron is drawn only where the point is at sea, so the land stays clear; clicking one opens a pop-up with its speed, compass direction and where it flows toward, in your units, naming the source and the selected forecast hour. The field comes from Open-Meteo Marine (Copernicus Marine, ~8 km), is independent of the selected weather model, follows the same forecast-time selector on its own 240-hour horizon, and retries and the quota 503 behave exactly as on the wind grid. Toggled in Map Settings (default: off); with it on, the map key at the top-left adds a row of chevrons listing the four tiers with their ranges in your speed unit.
- **Ocean Waves:** arrows over the water pointing where the waves travel, sized and coloured by significant wave height (0–1, 1–2, 2–4 and over 4 m; 0–3, 3–6, 6–13 and over 13 ft), at the same density as the currents and following the forecast time selector on their own 240-hour horizon. Arrows are drawn only over water: the wave models' own land mask is about 8 km wide, so their nearest "sea" cell can sit on a narrow island (Whidbey Island was the reported case), and every cell is checked against a bundled 1 km land mask before an arrow is placed. Clicking one shows the height, period and the direction the waves come from, plus the next 48 hours; waves and currents can be on together (arrows versus chevrons). Off by default in Map Settings, with its arrow tiers in the shared map key, and exports credit the Marine source while it is on.
- **Clickable Barbs:** Clicking any grid barb selects it — drawn larger with a white highlight ring — and opens a small pop-up with that point's wind speed, direction and temperature in your units, without saving it as a location and without another request — useful over open water where no place name exists. Clicking a saved location marker switches back to that location's highlight and pop-up.
- **Forecast Time Selector:** a bar under the map names the selected model with its update cadence, time horizon and last/next run time (for example `NOAA GFS Seamless · every 6 h · 16 days · run 12:00 UTC (next 18:00)`), and runs a track from now to that horizon with day labels, a "now" marker and a handle that moves in 1-hour steps. Drag or click the track, use the arrows, the keyboard (←/→ step, Home/End jump, Space plays) or play-pause (3 hours per tick, waiting for each step's data); Now returns to live values. Moving it redraws the barbs, the saved-location markers and the colour gradient for that hour, and both pop-ups name it. The selected hour is memory-only: the app opens at "now".
- **Map export:** the download-icon button in the top bar, immediately left of the Preferences gear, opens an export dialog for the view on screen — PNG or JPEG at 2x (with a quality choice for JPEG), or a single-page PDF on Letter or A4 in portrait or landscape, fitted to the page with its aspect ratio kept. Every file carries a header (the hour shown in your timezone and in UTC, the model and its run, the capture time), a legend and a footer (units, the base-map attribution and the app version). With the wind colour gradient on, the legend draws the same wind-speed scale as the strip on screen (same colours and tick labels in your speed unit) and the barb row is captioned "colour = temperature"; with it off the legend keeps the barb feathers and the six temperature bands. The barb row shows six examples — calm, 5, 10, 15, 20 and 50 kt — so the additive mid-range glyphs (a full barb plus a half, two full barbs) can be read too, and a narrow export shrinks the glyph rather than the caption (SCRUM-240). Leaflet controls and pop-ups are left out, the dialog previews the file name (named after the model and hour, e.g. `ecmwf_ifs_2026-11-18_1400PST.pdf`, falling back to `wind-map_...` for an unknown model), and the capture library and jsPDF load only when you export. The dialog is titled "Download map image", uses the download artwork in its header, and lets you edit the file name before exporting: the extension follows the format and reserved characters are removed. It also has a **Range** mode: pick a start hour, an end hour and an interval (1, 2, 3, 6 or 12 h) inside the model's forecast window, see a summary such as "5 captures from Mon 14:00 to Mon 18:00 PST" and a 24-capture cap, then capture one frame per hour with that hour's data and header. Progress shows "n of N" with a Stop capturing button; cancelling downloads nothing, and a failure names the hour and offers the frames captured so far. A range saves as **one ZIP** of PNG or JPEG images (one file per hour, named after its hour) or **one multi-page PDF** with a page per hour on Letter or A4 in either orientation; a single-hour range downloads that image directly. Both formats are named after the model, the first hour and the frame count (e.g. `best_match_2026-11-23_1400PST_5hours.zip`), PDF pages keep the single-page margins and aspect ratio, and the ZIP and PDF libraries load only for those formats. The 24-capture cap keeps a full range's pages in memory until the PDF is saved.
- **Forecast-time data:** the weather endpoints accept an hour-aligned `time` for any hour from now up to the selected model's horizon (7 days for Open-Meteo Best Match, 15 for ECMWF IFS, 15 for ECMWF AIFS, 16 for NOAA GFS, 3.5 for NOAA RRFS, 10 for CMC GEM, 7.5 for DWD ICON, 7 for NOAA NWS NDFD), and `/api/weather/models` reports each model's update cadence, horizon and last/next run time. `MapView` and the grid hook take the resulting `validTime`, which the selector above sets; without a selection the app shows current conditions.
- **Multiple Weather Models:** Dropdown selector supporting:
  - *Open-Meteo (Best Match)* (default)
  - *ECMWF IFS HRES 9 km*
  - *ECMWF AIFS (AI)*
  - *NOAA GFS Seamless*
  - *RRFS (North America)* (North America only; outside its domain the map shows no data rather than failing)
  - *CMC GEM Seamless*
  - *DWD ICON Seamless*
  - *NOAA NWS NDFD* (US only; the forecaster-edited grids from `api.weather.gov`)
- **Tide Pop-ups:** clicking a saved location or a wind barb also shows the tide there — height above mean sea level for the selected hour, plus the nearest low and high with their times. Tides come from Open-Meteo's Marine model, independent of the weather model, and the block is labelled *Not for navigation* because mean sea level is not a chart datum.
- **Location Lookup, No Saving:** typing in the search box runs a verified geocoding lookup through Open-Meteo's Geocoding API, with state/region and country disambiguation, and does not write anything: the chosen place is drawn on the map and opened exactly like a saved location — its wind, temperature and tide come from `/api/weather/point` — and it follows the model, timezone and forecast-hour selectors. It lives for the session only, searching again replaces it, and a reload forgets it. Startup geolocation likewise just frames the map.
- **Saved-location Markers:** the rows already in the database - the seeded Oak Harbor one, plus anything an earlier version saved - still draw on the map with their forecast and pop-up, and are the fallback view when geolocation is denied. There is no list, count or delete action (SCRUM-345): the app neither adds nor removes rows, and `GET /api/locations` is the read behind those markers.
- **Preferences Pop-up:** A gear icon in the top bar opens Preferences: timezone, temperature (°F / °C), wind speed (knots, km/h, mph, m/s) and wind direction display (barbs, cardinal directions, degrees), the last shown only in a barb's details pop-up. Each setting is independent (°F/°C changes only the temperature unit) and is saved in the browser, so it survives a reload.
- **Timezone Support:** Pacific Time by default, with quick switching across major world timezones from Preferences.
- **SQLite Persistence & Caching:** Forecast data is cached locally for 30 minutes (TTL) to ensure rapid response times (<3s SLA) and minimize external API calls. A forecast-hour grid request also stores every hour of that UTC day, so range exports reuse one upstream call per day, and transient Open-Meteo 429/5xx responses are retried with `Retry-After` or a short backoff instead of failing the request.
- **Quota Warning:** when Open-Meteo's daily request limit is reached (a persistent 429 after the retries), the grid endpoint answers `503` with the reset instant, and the app shows a dismissible warning naming when wind data should return in your timezone (e.g. `4:00 PM PST`). It appears once per reset window, so panning does not reopen a dismissed warning, and later pan or view changes recover on their own once the quota is back.
- **Default / Fallback Location:** Opens centred on you at zoom 10, the harbour scale the barbs and currents read at. It attempts browser geolocation first; if permission is denied, or on a fresh launch, it opens on Oak Harbor, Washington (`48.2939° N, 122.6064° W`) at the same zoom. Picking a location afterwards keeps whatever zoom you are at.

---

## Architecture

```
wind-map/
├── Dockerfile                   # Multi-stage build (Node build -> Python deps -> Alpine runtime)
├── cloudbuild.yaml              # Native amd64 image for the manual Cloud Run deploy
├── litestream.yml               # One GCS replica of /app/data/wind_map.db
├── requirements.in / .txt       # Pinned runtime dependencies (pip-compile)
├── requirements-dev.in / .txt   # Pinned test tools
├── VERSION                      # Release version, shown in the navbar and /api/health
├── docs/screenshot.png          # Screenshot shown above
├── release-notes/               # One notes file per release (x-x-x.md)
├── scripts/                     # rebuild-container.sh (local container), sync-ai-rules.py (renders the
│                                # generated AI rule files), jira_agent.py (agent Jira writes),
│                                # gcp-provision.sh, open-meteo-fallback.sh & open-meteo-fallback-startup.sh
│                                # (self-hosted fallback VM), build-land-mask.py (the bundled mask asset),
│                                # docker-entrypoint.sh (Litestream restore, then the app)
├── .kiro/steering/              # AI coding rules (source of truth)
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI application, /api/health, /api/ready, /api/config & static server
│   │   ├── config.py            # Settings & named constants (models, horizons, forecast shape, limits, timeouts)
│   │   ├── auth.py              # Optional Basic Auth and its failed-attempt cooldown
│   │   ├── database.py          # All table definitions, versioned migrations (PRAGMA user_version) & seed
│   │   ├── locations_repo.py    # Data access for saved locations
│   │   ├── dependencies.py      # Shared query params (model validation, timezone)
│   │   ├── net.py               # The real client address behind the Cloud Run proxy
│   │   ├── units.py             # Unit conversions & cache-key rounding
│   │   ├── models.py            # Pydantic data schemas
│   │   ├── data/                # land_mask_1km.bin.z, the bundled GLOBE land mask
│   │   ├── routers/             # API endpoints (locations, weather, grid, quota, currents, waves, tides,
│   │   │                        # geocode, feedback, map) plus errors.py, the shared failure helpers
│   │   └── services/            # open_meteo.py (shared HTTP client, retries, quota reset),
│   │                            # weather_service.py (cache → fetch → parse → store), forecast_parser.py
│   │                            # (pure parsing), forecast_cache.py (saved-location, point & grid-day
│   │                            # caches), grid_weather_service.py & grid_box.py (bbox maths),
│   │                            # currents_service.py, waves_service.py & marine_grid.py (marine grid &
│   │                            # point series), land_mask.py (GLOBE 1 km mask), tide_service.py,
│   │                            # geocode_service.py, nws.py & nws_parser.py (NOAA NDFD), model_info.py &
│   │                            # model_availability.py (run times, horizons, published runs),
│   │                            # time_window.py (forecast-hour validation), open_meteo_usage.py (spent
│   │                            # calls), jira_service.py, feedback_limiter.py & feedback_attachments.py
│   │                            # (in-app feedback), google_maps.py (Map Tiles sessions),
│   │                            # readiness.py (/api/ready: database, land mask, replica, quota)
│   └── tests/                   # Backend pytest suite (conftest.py fixtures, factories.py builders)
└── frontend/
    ├── src/
    │   ├── components/          # Navbar, MapView, WindOverlay, WindColorOverlay, WindColorLegend, WindBarb,
    │   │                        # CurrentOverlay, MapLegend, WaterCurrentChevron, WaveOverlay, WaveArrow,
    │   │                        # ForecastTimeSelector, AutocompleteDropdown, MapExportControl, MapExportDialog
    │   │                        # and its fields (ExportModeField, ExportRangeFields, ExportFormatFields,
    │   │                        # ExportRangeStatus, ExportTimesFields, mapExportOptions.ts),
    │   │                        # MapSettingsModal, PreferencesModal, QuotaWarningDialog,
    │   │                        # FeedbackModal, mapTiles.ts (base, chart, seamark & NONNA configs) and
    │   │                        # seamapLayer.ts (the lazily imported MapLibre style)
    │   ├── hooks/               # useSettings.ts (map settings, unit preferences, timezone), useLocations.ts,
    │   │                        # useForecast.ts (useAllWeather), useWindGrid.ts, useCurrentGrid.ts (240 h
    │   │                        # guard, abort, silent failure), useWaveGrid.ts, useMapExport.ts (capture &
    │   │                        # ranges), useBaseLayers.ts (bases, chart, seamarks & depth), useDataRefresh.ts,
    │   │                        # useModelAvailability.ts, useLocalStorageState.ts, useLatest.ts
    │   ├── api/                 # Typed API client (one request() helper, ApiError, quota parsing)
    │   ├── utils/               # units.ts (display formatting), forecastWindow.ts (selector maths),
    │   │                        # mapExport.ts (image header/legend/name), captureMap.ts (composition),
    │   │                        # captureDom.ts (tiles & capture filter), captureChrome.ts (header/legend/footer),
    │   │                        # captureReadiness.ts (what an export waits for), download.ts (encode & save),
    │   │                        # pdfExport.ts (PDF page fitting), exportRange.ts (range planning),
    │   │                        # rangeCapture.ts (per-hour capture), rangeOutput.ts (ZIP & multi-page PDF),
    │   │                        # windColorScale.ts (shared gradient stops), windBarb.ts (feather maths),
    │   │                        # currentTiers.ts & waveTiers.ts (tier tables behind glyphs and legends),
    │   │                        # tideBlock.ts, popupPlacement.ts, refreshHint.ts, preloadReload.ts,
    │   │                        # screenshotPaste.ts, feedbackAttachments.ts, clientInfo.ts, html.ts
    │   ├── test/                # Shared Leaflet mock, fixtures, test setup
    │   ├── assets/              # icon artwork
    │   ├── constants.ts         # Defaults, timezone list, storage keys
    │   ├── types.ts             # TypeScript interfaces
    │   ├── version.ts           # Injected __APP_VERSION__
    │   └── App.tsx              # Wires the hooks to the components
    ├── appVersion.ts            # Reads VERSION and GIT_SHA for the build
    ├── package.json             # React, Leaflet, MapLibre, TailwindCSS, Vite
    └── vite.config.ts           # Dev proxy configuration
```

---

## Quick Start with Docker

### 1. Build the Docker Image

```bash
docker build -t wind-map .
```

### 2. Run the Container with Persistent Storage

```bash
docker run -d -p 5005:5005 -v wind_data:/app/data --name wind-map wind-map
```

*(Optional: Pass your free CARTO API key to unlock watermark-free CARTO Dark Matter)*:
```bash
docker run -d -p 5005:5005 -e CARTO_API_KEY="$CARTO_API_KEY" -v wind_data:/app/data --name wind-map wind-map
```

*(Optional: Enable the in-app feedback button, which files Jira issues through one service account)*:
```bash
docker run -d -p 5005:5005 \
  -e JIRA_BASE_URL="https://nehes.atlassian.net" \
  -e JIRA_EMAIL="$JIRA_EMAIL" \
  -e JIRA_API_TOKEN="$JIRA_API_TOKEN" \
  -e JIRA_FEEDBACK_PROJECT="SCRUM" \
  -v wind_data:/app/data --name wind-map wind-map
```
Keep the email and token in your shell environment or a secret store, never in the repository. Without all three of `JIRA_BASE_URL`, `JIRA_EMAIL` and `JIRA_API_TOKEN` the button is hidden and `POST /api/feedback` returns 503. `FEEDBACK_MAX_PER_HOUR` (default 5) caps submissions per client IP. Up to three files can ride along in the same request — 4 MB each, 12 MB in total, and only images (PNG, JPEG, GIF, WebP), PDF or plain text — so the whole request stays under 12.5 MB, well below Cloud Run's 32 MiB limit; anything larger or of another type is refused with a short reason and nothing is filed. A screenshot can also be pasted into the open form; one over 4 MB is shrunk to JPEG automatically so it fits.

Open your browser at **[http://localhost:5005](http://localhost:5005)**.

---

### Map Layers, the CARTO Key and Google Satellite

Map Settings has one radio group for the base map and the overlay toggles beside it; the base table itself lives in
`frontend/src/components/mapTiles.ts`, so the radios, the navbar button and the export credits cannot drift apart.

- **CARTO Dark Matter (`carto_dark`, default):** the general substrate every other base is drawn over. It works without a key but carries CARTO's *"API KEY REQUIRED"* watermark until you add one.
  1. Visit **[carto.com/basemaps/apikey](https://carto.com/basemaps/apikey)** to get an instant free key (up to 5 million requests/month).
  2. Click the **Map** button in the app's top bar to paste and save your key directly in the UI, or pass it via `CARTO_API_KEY` environment variable.
- **OSM Dark / OSM Light (`osm_dark`, `osm_standard`):** keyless OpenStreetMap tiles, the dark one drawn through a CSS filter. They are an opt-in and never the default, and because OSM's policy forbids the pre-emptive tile fetching a range export does, the export dialog disables its **Range** mode on them and says `Time-lapsed exports not supported`.
- **NOAA (`paper_chart`):** NOAA's Chart Display WMS as the map itself — opaque, so it replaces the base rather than overlaying it — from zoom 12 and clipped at 49.6° N, with the edge drawn and the coverage explained on screen.
- **OpenWater (`seamap`):** Open Waters' vector nautical style through MapLibre, fetched on the first selection only. The renderer registers with the export readiness, so a capture right after the switch waits for its first paint.
- **Satellite (`google_satellite`):** Google Map Tiles hybrid imagery over the dark substrate, offered only when the server has `GCP_MAP_KEY` (`/api/map/google-session` proxies the session token and never sends the key to the browser). Export is disabled with the reason, because Google's terms forbid it.
- **Overlays:** the OpenSeaMap seamarks toggle and the CHS NONNA depth toggle are layers, not bases, so they never appear in the radio group. Both are off by default.

To stop the container:
```bash
docker stop wind-map && docker rm wind-map
```

### Password Protection and Litestream Replication

The container is ready for the public Google Cloud Run deployment (`SCRUM-133`). Two environment
variables control that mode; neither is needed for local use.

- **`APP_PASSWORD`** turns on HTTP Basic authentication for every route except `GET /api/health`.
  The username is ignored and one password is shared. Unset (the default) means open access, so
  `docker run`, `npm run dev` and the test suite behave exactly as before. The container never logs
  the password or the `Authorization` header.
- **`LITESTREAM_BUCKET`** turns on Litestream, which replicates `/app/data/wind_map.db` to that GCS
  bucket (`litestream.yml`) and restores it when a new instance starts with no database
  (`scripts/docker-entrypoint.sh`). Unset, the entrypoint runs Uvicorn directly.

```bash
# Local container with a password, no replication
docker run -d -p 5005:5005 -e APP_PASSWORD="$APP_PASSWORD" -v wind_data:/app/data --name wind-map wind-map
```

Google Cloud authentication for the bucket comes from Application Default Credentials of the
runtime service account; no key file is baked into the image.

### Google Cloud Infrastructure

`scripts/gcp-provision.sh` creates the stage-2 resources in project `wind-app-515017` (SCRUM-135).
It is idempotent, so running it again changes nothing and never rotates the stored password.

```bash
scripts/gcp-provision.sh                      # generates the shared password
APP_PASSWORD='...' scripts/gcp-provision.sh   # or uses a password you choose
CARTO_API_KEY='...' scripts/gcp-provision.sh  # optional, stores the CARTO key too
```

It provisions:

- the private bucket `gs://wind-map-litestream-wind-app-515017` in `us-west1`, with uniform
  bucket-level access, public access prevention and a 7-day abort of unfinished uploads;
- the Secret Manager secrets `APP_PASSWORD`, and `CARTO_API_KEY` and `JIRA_API_TOKEN` when values
  are supplied;
- the service account `wind-map-runner@wind-app-515017.iam.gserviceaccount.com`, with
  `roles/storage.objectAdmin` on the bucket and `roles/secretmanager.secretAccessor` on the secrets.

It finishes by impersonating that service account to write, read and delete a probe object in the
bucket and to read `APP_PASSWORD`, which is the access the deployed container gets. For that check
the script grants your own account `roles/iam.serviceAccountTokenCreator` on the runner; the deployed
container does not use it. The password is never printed; read it with:

```bash
gcloud secrets versions access latest --secret=APP_PASSWORD --project=wind-app-515017
```

### Self-Hosted Open-Meteo Fallback

The SCRUM-236 spike recommended a self-hosted Open-Meteo instance as a fallback for the free API,
for when the 10,000-calls-a-day limit starts to bite (SCRUM-265). The setup is committed as code and
**creates nothing on its own**: `plan` is the default command, and `create` and `delete` refuse to
run without `--yes`, so no script or agent can start billing by accident.

```bash
scripts/open-meteo-fallback.sh plan          # what would be created and what it costs (default)
scripts/open-meteo-fallback.sh status        # read-only: does it exist, and is it running?
scripts/open-meteo-fallback.sh create --yes  # creates it; about $58.92/month while it exists
scripts/open-meteo-fallback.sh delete --yes  # deletes instance, disk and firewall; back to $0
```

#### 1. Before you start

`gcloud` must work and be authenticated against the project that holds the app:

```bash
gcloud auth login
gcloud config set project wind-app-515017
gcloud auth list          # the account must be active
```

`create` enables the Compute Engine API and creates an instance and a firewall rule, so the account
needs `roles/compute.instanceAdmin.v1`, `roles/compute.securityAdmin` and
`roles/serviceusage.serviceUsageAdmin` on the project (project owner or editor covers all three).
If `gcloud` fails with a `certifi/cacert.pem` `FileNotFoundError`, the SDK installation is broken
rather than Python: run `gcloud components reinstall` before going further.

#### 2. Look before you leap

```bash
scripts/open-meteo-fallback.sh plan
```

This prints the zone, instance name, machine type, disk, firewall source range and the monthly
estimate, and it makes no Google Cloud calls at all. What `create` would build:

- one Compute Engine `e2-standard-2` (2 vCPU, 8 GB) in `us-west1-b`, the same region as Cloud Run;
- a 100 GB `pd-balanced` boot disk that is also the Open-Meteo cache (`CACHE_SIZE=32GB`);
- Container-Optimized OS running the Open-Meteo image pinned by digest, pointed at the public AWS
data, with a ten-minute warm-up loop for the default Oak Harbor view;
- a firewall rule opening `tcp:8080` only to the Serverless VPC Access connector's range
(`10.8.0.0/28`); the instance's own external address exists only for its outbound S3 download, and
nothing on the internet can reach the API.

Override any of it with environment variables, e.g.
`OPEN_METEO_INSTANCE=open-meteo-dev OPEN_METEO_SOURCE_RANGES=10.9.0.0/28`; see
`scripts/open-meteo-fallback.sh --help`.

#### 3. Create it

```bash
scripts/open-meteo-fallback.sh create --yes
```

It creates the firewall rule before the instance, so port 8080 is never briefly open to the world,
and it is idempotent: resources that already exist are left alone. The command ends by printing the
verification steps below. Expect the first forecast request to take up to about two minutes while
the VM pulls model metadata from S3; after that the same area answers in tens of milliseconds.

#### 4. Verify it

No public port is open, so reach it through an IAP tunnel:

```bash
gcloud compute ssh open-meteo-fallback --project=wind-app-515017 --zone=us-west1-b \
  --tunnel-through-iap -- -N -L 8080:localhost:8080 &

curl -fsS 'http://127.0.0.1:8080/v1/forecast?latitude=48.2939&longitude=-122.6064&current=temperature_2m,wind_speed_10m' \
  | head -c 300
```

Then check both containers on the VM itself (the API, and the warm-up loop that keeps the default
view fast):

```bash
gcloud compute ssh open-meteo-fallback --project=wind-app-515017 --zone=us-west1-b \
  --tunnel-through-iap --command 'sudo docker ps; sudo docker logs --tail 20 open-meteo-warm'
```

A healthy instance shows `open-meteo` and `open-meteo-warm` as `Up`, and the warm log repeats
`warm request failed` only while the API is still starting. `scripts/open-meteo-fallback.sh status`
reports whether the instance exists and its state.

#### 5. What it costs, and how to stop paying

About **$58.92 a month** at us-west1 list prices: `e2-standard-2` $48.92 and the 100 GB disk
$10.00. Leaving the VM stopped would still bill the disk, so the zero-cost state is deletion:

```bash
scripts/open-meteo-fallback.sh delete --yes
```

That removes the instance (with its boot disk, and with it the cache) and the firewall rule.
Creating it again re-downloads what it needs. The Serverless VPC Access connector that lets Cloud
Run reach it is **not** created here: it costs about $9 a month and belongs with the app-side
fallback in SCRUM-266.

#### 6. Using it from the app

Not wired up yet. SCRUM-264 adds `OPEN_METEO_BASE_URL` and `OPEN_METEO_MARINE_BASE_URL`, and
SCRUM-266 adds the connector plus the switch to the fallback on 429/503. At that point the app
points at the instance's internal IP (printed by `status`) and the pre-warmed cache makes the first
fallback request usable rather than cold.

#### 7. Troubleshooting

- **`gcloud` fails before doing anything** with `lib/third_party/requests/...` and
  `certifi/cacert.pem`: the SDK is broken, not Python. `gcloud components reinstall`.
- **`status` says the instance is absent after `create`**: the script and the previous command may
  be looking at different projects or zones; check `GCP_PROJECT`, `GCP_ZONE` and
  `gcloud config list`.
- **Cloud Run cannot reach port 8080**: the firewall's source range must match the connector's
  range, and the connector does not exist until SCRUM-266.
- **The first request is very slow** (up to 133 s in the spike): the cache is cold. The warm-up
  loop covers the default view every ten minutes; a new area pays a few seconds, and an S3
  background update can still cost around 11 s.
- **Disk full**: the cache is capped at 32 GB inside 100 GB, and container logs rotate at 50 MB × 3.

#### Licence

The Open-Meteo image is AGPL-3.0, so offering the app as a service requires offering its
corresponding source even when the image is unmodified; the weather data is CC BY 4.0, which the
app already attributes.

### Google Cloud Run Deployment

The public deployment runs the same image on Cloud Run behind HTTP Basic Auth, with SQLite
replicated to the bucket above (SCRUM-136). It is live at
<https://wind-map-qhtz2eay6a-uw.a.run.app> (username ignored, password from Secret Manager).

**Merging into `master` deploys it** (SCRUM-189, SCRUM-223), so only a release reaches production;
a `develop` merge rebuilds the local container instead. `.github/workflows/deploy-cloud-run.yml` builds
the image for `linux/amd64` with the merge commit, pushes it to Artifact Registry as
`VERSION-<merge-sha>` and `latest`, rolls the service and fails unless `/api/ready` reports
`status: ok` with a `version` matching `VERSION` (SCRUM-350). A feature that needs testing on the public URL is deployed on purpose from the Actions
tab by choosing its branch. Authentication is keyless: the workflow
exchanges GitHub's OIDC token for short-lived credentials through the Workload Identity pool
`github`, which only accepts repository `amesclar/wind-map`, so no service account key is stored in
GitHub. The deploy identity `wind-map-deployer@wind-app-515017.iam.gserviceaccount.com` may push the
image, deploy the service and act as the runner; it cannot read the password or write the bucket.

The workflow applies these settings:

| Setting | Value |
| :--- | :--- |
| Image | `us-west1-docker.pkg.dev/wind-app-515017/wind-map/wind-map:VERSION-<sha>` |
| Service account | `wind-map-runner@wind-app-515017.iam.gserviceaccount.com` |
| Env and secret | `LITESTREAM_BUCKET=wind-map-litestream-wind-app-515017`, `JIRA_BASE_URL`, `JIRA_EMAIL`; `APP_PASSWORD`, `CARTO_API_KEY`, `JIRA_API_TOKEN` and `GCP_MAP_KEY` from Secret Manager |
| Scaling | `--max-instances=1 --min-instances=0 --no-cpu-throttling` (one writer, CPU always allocated) |
| Access | `--allow-unauthenticated`; the app's Basic Auth is the gate, not IAM |

**Manual deploy (emergency fallback).** If Actions is unavailable, build and deploy by hand; Cloud
Build builds natively for amd64 and pushes both tags.

```bash
IMAGE=us-west1-docker.pkg.dev/wind-app-515017/wind-map/wind-map
TAG=$(cat VERSION)-$(git rev-parse --short HEAD)
gcloud builds submit --project=wind-app-515017 --config=cloudbuild.yaml \
  --substitutions=_TAG=$TAG,_GIT_SHA=$(git rev-parse --short HEAD)

gcloud run deploy wind-map --project=wind-app-515017 --region=us-west1 \
  --image="$IMAGE:$TAG" --port=5005 \
  --service-account=wind-map-runner@wind-app-515017.iam.gserviceaccount.com \
  --memory=512Mi --max-instances=1 --min-instances=0 --no-cpu-throttling \
  --allow-unauthenticated \
  --set-env-vars=LITESTREAM_BUCKET=wind-map-litestream-wind-app-515017,JIRA_BASE_URL=https://nehes.atlassian.net,JIRA_EMAIL=you@example.com \
  --set-secrets=APP_PASSWORD=APP_PASSWORD:latest,CARTO_API_KEY=CARTO_API_KEY:latest,JIRA_API_TOKEN=JIRA_API_TOKEN:latest
```

Cloud Run must allow unauthenticated requests so the app can answer with its own Basic Auth
challenge; IAM is not the gate. Without `APP_PASSWORD` the same command would publish an open site,
so the secret is part of the deployment, not an option.

**Single writer.** Litestream replicates one database and assumes one writer, so the service is
capped at one instance (`--max-instances=1`) with CPU always allocated (`--no-cpu-throttling`).
Scaling to zero is safe: the next instance restores the database from the bucket before serving,
and the entrypoint creates the schema when neither a local database nor a replica exists yet.

**Verify the deployment.**

```bash
URL=$(gcloud run services describe wind-map --region=us-west1 --format='value(status.url)')
curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/health"   # 200, no credentials
curl -s -o /dev/null -w '%{http_code}\n' "$URL/"             # 401
curl -s -u "wind-map:$(gcloud secrets versions access latest --secret=APP_PASSWORD)" \
  -o /dev/null -w '%{http_code}\n' "$URL/"                   # 200
```

To prove persistence, create a location and then replace the instance (a revision-level change such
as `--update-env-vars`), and check that `GET /api/locations` still returns it; the new instance has
an empty disk and must restore the database from GCS.

**Rollback.** Every deployment creates a revision; move traffic back, or redeploy the previous tag.

```bash
gcloud run revisions list --service=wind-map --region=us-west1
gcloud run services update-traffic wind-map --region=us-west1 \
  --to-revisions=wind-map-00001-abc=100        # the revision to go back to
gcloud run services update-traffic wind-map --region=us-west1 --to-latest   # back to the newest
```

**Runtime secrets (SCRUM-190).** The service reads three secrets, and the workflow injects all of
them: `APP_PASSWORD` (Basic Auth), `CARTO_API_KEY` (map tiles) and `JIRA_API_TOKEN` (in-app
feedback, together with the non-secret `JIRA_BASE_URL` and `JIRA_EMAIL`). They are listed in one
place in the workflow because a deploy that names only some of them detaches the rest, which is
exactly what used to drop the CARTO and Jira values on every merge.

`scripts/gcp-provision.sh` creates the secrets and grants the runner access to each of them, so run
it before the first deploy: `gcloud run deploy` fails when a referenced secret does not exist.
Without a CARTO key the map uses the OpenStreetMap tiles; without the Jira trio the feedback button
stays hidden.

---

## Local Development Setup

Requires **Node 24** (`frontend/package.json` `engines`) and **Python 3.14** — the same versions CI and the Docker image use.

### Backend (Python)

1. Create and activate a virtual environment:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements-dev.txt
   ```
   (`requirements.txt` holds pinned runtime dependencies only and is what the Docker image installs; `requirements-dev.txt` adds the pinned test tools.)

#### Updating Python dependencies
`requirements.txt` and `requirements-dev.txt` are generated and pinned with `==`, so every build installs the same versions, and the top-level `requirements.in` and `requirements-dev.in` are pinned to exact versions too: no `>=` ranges, so a rebuild never resolves something newer than what was tested. Do not edit the generated files by hand. To add or upgrade a package, change the exact version in `requirements.in` (runtime) or `requirements-dev.in` (tests), then regenerate in the same Python and OS as the Docker image, run the tests, and commit all changed files:
```bash
docker run --rm -v "$PWD":/w -w /w python:3.14-alpine sh -c \
  "pip install -q pip-tools && \
   pip-compile -q --strip-extras --annotation-style=line -o requirements.txt requirements.in && \
   pip-compile -q --strip-extras --annotation-style=line -o requirements-dev.txt requirements-dev.in"
```
To upgrade everything to the latest allowed versions, add `--upgrade` to both `pip-compile` commands.
3. Run backend tests:
   ```bash
   pytest backend/tests
   ```
4. Start development backend server:
   ```bash
   uvicorn backend.app.main:app --reload --port 5005
   ```

### Frontend (Node.js)

1. Navigate to `frontend/`:
   ```bash
   cd frontend
   npm install
   ```
2. Start Vite development server:
   ```bash
   npm run dev
   ```
3. Open **http://localhost:5173** (API requests are automatically proxied to port 5005).

Cross-origin API access is off by default. If you call the API from another origin, set `CORS_ORIGINS` (comma-separated), e.g. `CORS_ORIGINS=http://localhost:3000`; `GET` and `POST` are the methods it allows, since no route serves anything else.

`NWS_USER_AGENT` identifies the app to NOAA's NDFD API (`api.weather.gov`, the *NOAA NWS NDFD* model). NWS asks every client to send an application name and a contact address and answers `403` to an empty User-Agent, so set it to something like `NWS_USER_AGENT="wind-map/0.11 (you@example.com)"`. When it is unset the app sends `wind-map (+https://github.com/amesclar/wind-map)` and logs a warning at startup naming the variable, so a missing contact shows up in `docker logs` instead of in NOAA's traffic.

---

## REST API Reference

| Method   | Endpoint              | Description                                          |
| -------- | --------------------- | ---------------------------------------------------- |
| `GET`    | `/api/health`         | Liveness: the process answers, with the app version  |
| `GET`    | `/api/ready`          | Readiness: per-dependency status; 503 when the database or land mask is unavailable |
| `GET`    | `/api/config`         | Public frontend config: a server-side CARTO key when set, `feedback_enabled` and `google_satellite_enabled` |
| `GET`    | `/api/locations`      | List all saved locations                             |
| `POST`   | `/api/locations`      | Save a new verified location                         |
| `GET`    | `/api/weather/models` | List models with update cadence, horizon and run times |
| `GET`    | `/api/weather/models/{model}/availability` | When that model's newest run was published, and when the next is due (nulls when it publishes no metadata) |
| `GET`    | `/api/weather`        | Get 48h forecast & current conditions for a location |
| `GET`    | `/api/weather/all`    | Get current conditions (or one forecast hour) for all saved locations |
| `GET`    | `/api/weather/point`  | Get 48h forecast for an arbitrary lat/lon point (no saved location needed) |
| `GET`    | `/api/weather/grid`   | Get wind for a lat/lon bounding box grid, now or at a forecast hour (powers the barb overlay) |
| `GET`    | `/api/weather/quota`  | Open-Meteo calls charged today, the last 14 days, and the latest quota headers |
| `GET`    | `/api/currents/grid`  | Get surface current for a lat/lon bounding box grid, now or at a forecast hour (powers the currents overlay) |
| `GET`    | `/api/currents/point` | Get the 240-hour surface-current series for an arbitrary lat/lon point |
| `GET`    | `/api/waves/grid`     | Get wave height, direction and period for a lat/lon bounding box grid, now or at a forecast hour |
| `GET`    | `/api/waves/point`    | Get the 48-hour wave series for an arbitrary lat/lon point |
| `GET`    | `/api/tides/point`    | Get sea level at a point for the selected hour, with the nearest high and low |
| `GET`    | `/api/geocode?q=...`  | Autocomplete search for cities & coordinates         |
| `GET`    | `/api/map/google-session` | Get a Google Map Tiles session token and tile URL (needs `GCP_MAP_KEY`; 503 without it) |
| `POST`   | `/api/feedback`       | File in-app feedback as a Jira issue, with up to 3 attachments (needs the Jira variables below; 503 otherwise) |
| `GET`    | `/docs`               | Interactive Swagger / OpenAPI documentation          |

The weather endpoints accept `model` (one of the ids from `/api/weather/models`; anything else is a 422) and `timezone` (IANA name, default `America/Los_Angeles`). Provider failures return 502 with a short message; details are in the server log, and a transient 5xx/429 is retried twice before it gets that far.

All four also accept an optional `refresh=true` (SCRUM-113): the forecast and grid caches serve a row as usual unless it predates the model's newest published run, so a click refetches only stale data and a stale tab sending the flag by hand cannot spend a pointless Open-Meteo call. A grid refresh asks upstream for the stale points only. The app's refresh button enables itself exactly when such a newer run exists, and a styled hover hint on the disabled icon names the next run — or says the time is unknown when the model publishes no next one.

With `model=nws_ndfd` the forecast comes from NOAA's NDFD grids instead of Open-Meteo. NDFD covers the US only, so a location outside it answers **404** with a fixed message rather than a forecast, and `/api/weather/all` leaves that location out so its marker shows no data. The wind grid, the colour gradient and the currents stay on Open-Meteo whatever model is selected, because NDFD needs one request per point.

The endpoints that go upstream — wind and point forecasts, waves, currents, tides, geocoding and the Google session — are limited per client address (SCRUM-351): `RATE_LIMIT_PER_MINUTE` (default 60) refills a bucket that stores `RATE_LIMIT_BURST` (default 20), and `RATE_LIMIT_ENABLED=0` switches the limit off. A token is spent only when an upstream call is about to be made, so a request the SQLite cache answers costs nothing. Over the bucket the API answers **429** with `Retry-After` and `{"code": "rate_limited", "retry_after": <seconds>}`, which the app shows in the same dismissible dialog as the Open-Meteo quota warning.

`GET /api/ready` is the operational check (SCRUM-350). It reports the version being served and one entry per dependency: `database` (a read plus a write lock, rolled back), `land_mask`, `litestream` (`configured` on Cloud Run, `disabled` locally) and `open_meteo_quota` with today's charged calls against the free daily limit. It answers **503** when the database cannot be read or written or the land mask did not load, and **200** with `status: degraded` once the day's spend reaches the warning fraction, since the app still serves. `/api/health` stays the cheap liveness answer, and both are reachable without the shared password so monitoring can poll them; `docs/operations.md` covers the Cloud Monitoring checks.

The exception is exhausted quota. When Open-Meteo keeps answering 429 after the retries, `/api/weather/grid` returns **503** with `{"code": "open_meteo_quota_exhausted", "message": ..., "reset_at": <ISO 8601 or null>}` and, when the reset instant is known, a `Retry-After` header with the seconds remaining. The frontend turns that into the quota warning described above.

`/api/weather`, `/api/weather/all`, `/api/weather/point` and `/api/weather/grid` also accept an optional `time`: an ISO 8601, hour-aligned instant with an offset (e.g. `2026-11-23T12:00:00Z`). It must fall between the current hour and the selected model's horizon; otherwise the response is 422 with a message naming the limit. Omit it for live `current` conditions, which is what the app still requests. With `time`, `current` describes that hour (and `valid_time` repeats it), grid points carry their hour in `time`, and both the grid and forecast caches are keyed by hour.

`/api/currents/grid` and `/api/currents/point` take the same bounding box or coordinates and the same optional `time`, but no `model`: currents come from a single field (Open-Meteo Marine, Copernicus Marine) whose 240-hour horizon does not depend on the selected weather model, and a `time` beyond it is a 422 naming that limit. Land points are left out of a grid response — an inland box answers `{"points": []}` — and are cached along with the water ones, so panning back inland does not repeat the upstream call.

`/api/waves/grid` and `/api/waves/point` take the same arguments with their own 240-hour `time` limit. The Marine API answers an inland request with its nearest sea cell, so a value whose cell is farther than half the grid spacing (3 km floor, 5 km for a single point) is treated as no waves: an inland node is absent instead of showing open-water height. Every surviving cell is also tested against the bundled GLOBE 1 km land mask (`backend/app/data/land_mask_1km.bin.z`, NOAA/NCEI, v1.0, doi:10.7289/V52R3PMS, rebuilt by `scripts/build-land-mask.py`), because the models' own 8 km mask puts sea cells on narrow islands; a cell on land is dropped as well, and a missing asset fails open. Heights are metres and `direction_deg` is where the waves come from.

---

## Versioning

The app version follows the release version. The `VERSION` file in the project root (e.g. `0.8.2`) is the single source of truth: the backend reports it from `GET /api/health` and the API docs, and the navbar shows it. For each release `vX.Y.Z`, update `VERSION` and `frontend/package.json` to `X.Y.Z` before tagging:

```bash
echo "X.Y.Z" > VERSION
(cd frontend && npm version X.Y.Z --no-git-tag-version --allow-same-version)
```

Tests fail if the two files disagree.

The displayed version also carries the short commit hash, e.g. `v0.8.2-2af202f` in the navbar and `"version": "0.8.2-2af202f"` from `/api/health`, so a running build can be traced to a commit. `VERSION`, `frontend/package.json` and release tags stay plain `X.Y.Z` / `vX.Y.Z`; the hash is build metadata. `scripts/rebuild-container.sh` passes it as the `GIT_SHA` build arg (the `Dockerfile` gives it to the Vite build and the backend); a local frontend build falls back to `git rev-parse --short HEAD`, and a build with no hash shows plain `X.Y.Z`. When the user asks for a build to test, bump the last digit as well (`0.8.2` -> `0.8.3`): that is not a release, so it needs no release notes or tag.

Every release also ships release notes in `release-notes/x-x-x.md` (dots replaced by hyphens, e.g. `0-8-2.md`), committed with the version bump and used for the GitHub release.

---

## AI coding rules

`.kiro/steering/*.md` is the single source of truth for the project rules, and Kiro reads it directly. `python scripts/sync-ai-rules.py` renders the complete body for every other agent, and the generated files must not be edited by hand: a pytest test fails when one is stale.

- **`AGENTS.md`** (Freebuff and Codebuff): the complete rule body. Freebuff reads up to 64,000 characters, so there is no byte budget and no second tier.
- **`GEMINI.md` and `.config/antigravity/instructions.md`** (Antigravity): the same complete body.
- **`.freebuff/rules.md`** (Freebuff): the same body plus the workflow inventory — the skills in `.agents/skills/` and the Kiro post-task hook.

To change a rule, edit `.kiro/steering/`, run `python scripts/sync-ai-rules.py`, and commit the steering change with the regenerated `AGENTS.md`, `GEMINI.md`, `.config/antigravity/instructions.md` and `.freebuff/rules.md`.

---

## Testing

Backend test suite coverage includes:
- Health check verification
- Database seeding with default location (Oak Harbor, WA)
- Location reads and creation (duplicate detection included), and that the delete route is gone
- Open-Meteo weather forecast retrieval (16 data points over 48 hours)
- 30-minute SQLite caching verification (<0.5s response time on cache hit)
- Mathematical conversion helpers (wind speed units, temperature, cardinal degrees)
- Point weather endpoint — arbitrary lat/lon forecast with correct N/S/E/W name formatting and coordinate validation
- Wind grid endpoint — bounding box grid generation, per-point caching, batch Open-Meteo fetch, bbox/dimension validation, and one upstream call per UTC day for an hour range
- Ocean currents — marine grid and point endpoints, the 240-hour limit, land points dropped and cached, the schema v4 `grid_currents_cache` table, and the shared retry/quota path
- Ocean waves — the grid and point endpoints, the snapped-cell land filter, the 240-hour limit, the schema 10 `grid_waves_cache` table and the shared retry/quota path
- Tides — the point endpoint, the 240-hour limit, land and water points, and the shared quota path
- Documentation — every production module, API route and architecture-tree path named in the README, and every `# ` section of `requirements.md` listed in the documentation rule (`backend/tests/test_docs.py`), plus the generated AI rule files (`test_ai_rules_sync.py`)
- Open-Meteo retries, `Retry-After` handling and the quota 503 with its reset time

Frontend test suite coverage includes:
- Wind barb SVG generation (feather counts, pennants, calm circles, direction encoding, temperature color, label rendering)
- Grid wind barb SVG and marker icons (temperature color with green fallback, barb counts by speed, calm circle, rotation, selected highlight ring)
- Barb pop-up values in the chosen units, and the barb highlight clearing when a saved location is picked
- Forecast window maths (steps, snapping, day marks, labels) and the selector's arrows, keyboard, Now and play behaviour with the model metadata
- Both pop-ups naming the selected forecast hour, and the whole map moving when it changes
- Image header, footer and file name (local and UTC time, model, units, attribution, version), the legend in each speed unit, and the captured composition
- `fetchWindGrid` and `fetchPointWeather` API client functions (endpoint URLs, query params, error handling)
- `MapSettingsModal` wind overlay toggle (aria-pressed state, callback direction)
- `PreferencesModal` controls, close buttons, and saved preferences restored on reload
- Map stacking context isolation, selected-marker highlight and pop-ups in the chosen units
- Full App integration: initial load, map marker click and selection, and a lookup from the search box
- Quota warning: reset-time formatting, the 503 parsed into a warning, and one dialog per reset window
- Wind colour legend stacking above the Leaflet panes
- Base maps — the six bases and how each is mounted, the paper chart's coverage clip and tile-failure notices, the OpenStreetMap range-export restriction, and the Seamap layer's lazy load and export readiness
- Model availability: the published-run times behind the refresh button, nulls for composites included
- Export ranges — planning, pacing, the ZIP and multi-page PDF output, and the capture-readiness wait
- Current chevrons (tier by speed, rotation, land filtering), the currents overlay and its pop-up, the shared tier range formatter, the top-left currents key, and the Water Currents toggle's aria state and independence from both wind layers


Run tests locally via:

```bash
# Backend
pytest backend/tests

# Frontend
cd frontend && npm run test -- --run

# Frontend lint (TypeScript + React hooks rules, zero warnings)
cd frontend && npm run lint

# Frontend type check, including test files
cd frontend && npm run typecheck

# Backend suite inside the Docker test stage, which adds the bash that the
# shipped image omits; a plain `docker build .` still produces the runtime image
docker build --target test -t wind-map:test . && docker run --rm wind-map:test pytest --cov
```

Backend tests use a temporary database per test and block real Open-Meteo calls (`backend/tests/conftest.py`); use the `open_meteo` fixture to stub responses. Frontend tests share a Leaflet mock and data builders in `frontend/src/test/`.

## Quality and Security Checks

GitHub Actions runs these on every pull request to `develop` or `master` and on pushes to those branches (`.github/workflows/`):

| Check | What it does | Run locally |
| :--- | :--- | :--- |
| Ruff | Python lint, including security and `UP` pyupgrade rules, and formatting (`ruff.toml`) | `ruff check . && ruff format --check .` |
| pytest coverage | Backend tests; fails below the threshold in `.coveragerc` | `pytest --cov` |
| pip-audit | Known vulnerabilities in `requirements.txt` | `pip-audit -r requirements.txt` |
| ESLint, `tsc` | Frontend lint and type-check | `cd frontend && npm run lint && npm run typecheck` |
| Vitest coverage | Frontend tests; fails below the thresholds in `frontend/vitest.config.ts` | `cd frontend && npm run test:coverage` |
| `npm audit` | Fails on high or critical advisories in production dependencies; the full audit is informational | `cd frontend && npm audit --omit=dev` |
| Docker build, smoke test, Trivy | Builds the image, checks `/api/health`, fails on fixable HIGH or CRITICAL vulnerabilities | `docker build -t wind-map:ci .` |
| CodeQL | Static analysis for Python and JavaScript/TypeScript (also weekly) | runs on GitHub |
| Dependabot | Weekly update PRs for pip, npm, Docker and GitHub Actions (target `develop`) | runs on GitHub |

Coverage floors are 97% for the backend (`.coveragerc`) and 90% statements / 82% branches / 86% functions / 91% lines for the frontend (`frontend/vitest.config.ts`). They were set a little below the baseline when added, so CI fails on a real drop but not on noise. Raise them as coverage improves.

Ruff enforces lint and formatting: `ruff check .` includes the `UP` pyupgrade rules, and `ruff format --check .` fails on unformatted Python. Both run in CI. The formatting-only commit is listed in `.git-blame-ignore-revs`, so `git blame` skips it once that file is configured in your clone (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).
