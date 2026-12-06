# Wind Map 🌬️🗺️

A standalone, minimalist dark-mode application that displays live weather forecasts and meteorological wind barbs on an interactive map.

Built with **FastAPI (Python 3.14)** on the backend and **React + Vite + Leaflet + TailwindCSS** on the frontend, packaged in a self-contained multi-stage Docker container.

![Wind Map showing wind barbs and the wind colour gradient over Puget Sound](docs/screenshot.png)

*Wind grid barbs, temperature-coloured barbs, the wind colour gradient and the forecast time selector over Puget Sound.*

---

## Quick start

```bash
docker build -t wind-map .
docker run -d -p 5005:5005 -v wind_data:/app/data --name wind-map wind-map
```

Open **[http://localhost:5005](http://localhost:5005)**.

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
├── feedback/                    # The feedback tool copied at feedback-v0.1.0 (api/), pinned in tools.lock
├── tools.lock                   # Every copied tool: repo, tag, path and sha256; tools-pin.yml refetches them
├── scripts/                     # rebuild-container.sh (local container), rules.py (renders the generated
│                                # generated AI rule files), jira_agent.py (agent Jira writes),
│                                # gcp-provision.sh, open-meteo-fallback.sh & open-meteo-fallback-startup.sh
│                                # (self-hosted fallback VM), build-land-mask.py (the bundled mask asset),
│                                # docker-entrypoint.sh (Litestream restore, then the app)
├── .rules/                      # AI coding rules: vendored core, stack profile, group and local layers
├── rules.json                   # Pinned upstream tag, stack, parameters, targets and overrides
├── .kiro/steering/              # the generated Kiro copy of the rules
├── packages/weather-core/       # Shared weather layer (SCRUM-692): transport, providers, policy, cache
├── packages/chart-render/       # Shared chart maths (SCRUM-697): barbs, colour scale, current and wave tiers
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI application, /api/health, /api/ready, /api/config & static server
│   │   ├── config.py            # Settings and timeouts; re-exports the catalogue and the limits below
│   │   ├── open_meteo_config.py # The configurable Open-Meteo bases and provider timeouts (SCRUM-264)
│   │   ├── model_catalogue.py   # The selectable models, their horizons and publication clocks
│   │   ├── limits.py            # Grid size, request chunking and the marine horizons
│   │   ├── database.py          # All table definitions, versioned migrations (PRAGMA user_version) & seed
│   │   ├── locations_repo.py    # Data access for saved locations
│   │   ├── dependencies.py      # Shared query params (model validation, timezone)
│   │   ├── net.py               # The real client address behind the Cloud Run proxy
│   │   ├── feedback_settings.py # The copied feedback tool's settings, from this app's config (SCRUM-652)
│   │   ├── units.py             # Unit conversions & cache-key rounding
│   │   ├── models.py            # Pydantic data schemas
│   │   ├── data/                # land_mask_1km.bin.z, the bundled GLOBE land mask
│   │   ├── routers/             # API endpoints (locations, weather, grid, quota, currents, waves, tides,
│   │   │                        # geocode, map) plus errors.py, the shared failure helpers
│   │   └── services/            # open_meteo.py (shared HTTP client, retries, quota reset),
│   │                            # weather_service.py (cache → fetch → parse → store), forecast_parser.py
│   │                            # (pure parsing), forecast_cache.py (saved-location, point & grid-day
│   │                            # caches), grid_weather_service.py, grid_weather_cache.py (its SQLite
│   │                            # read/write) & grid_box.py (bbox maths),
│   │                            # currents_service.py, waves_service.py & marine_grid.py (marine grid &
│   │                            # point series), land_mask.py (GLOBE 1 km mask), tide_service.py,
│   │                            # geocode_service.py, nws.py & nws_parser.py (NOAA NDFD), model_info.py &
│   │                            # model_availability.py (run times, horizons, published runs),
│   │                            # time_window.py (forecast-hour validation), open_meteo_usage.py (spent
│   │                            # calls), rate_limit.py (per-client limits on the upstream routes),
│   │                            # google_maps.py (Map Tiles sessions),
│   │                            # readiness.py (/api/ready: database, land mask, replica, quota)
│   └── tests/                   # Backend pytest suite (conftest.py fixtures, factories.py builders)
└── frontend/
    ├── src/
    │   ├── components/          # Navbar, MapView, WindOverlay, WindColorOverlay, WindColorLegend, WindBarb,
    │   │                        # CurrentOverlay, MapLegend, WaterCurrentChevron, WaveOverlay, WaveArrow,
    │   │                        # ForecastTimeSelector, AutocompleteDropdown, MapExportControl, MapExportDialog
    │   │                        # and its fields (ExportModeField, ExportRangeFields, ExportFormatFields,
    │   │                        # ExportRangeStatus, ExportTimesFields, mapExportOptions.ts),
    │   │                        # MapNotices.tsx (the notice stack over the map), locationMarker.ts (the
    │   │                        # saved-location icon and pop-up),
    │   │                        # MapSettingsModal and its sections (MapSettingsBaseMap, MapSettingsCartoKey,
    │   │                        # MapSettingsLayers, mapSettingsSchema, mapSettingsControls,
    │   │                        # mapSettingsTheme), AppDialogs (the five dialogs App opens), PreferencesModal,
    │   │                        # QuotaWarningDialog, OfflineNotice (the offline bar, SCRUM-522),
    │   │                        # mapTiles.ts (the base-map table), mapChartSources.ts (NOAA, CHS and Seamap),
    │   │                        # mapOverlays.ts (seamarks and NONNA depth), mapGoogle.ts (the satellite
    │   │                        # session) and seamapLayer.ts (the lazily imported MapLibre style)
    │   ├── hooks/               # useMapInstance.ts (the Leaflet map, its zoom and the export registration),
    │   │                        # useSavedLocationMarkers.ts (markers, fly-to, pop-up tide),
    │   │                        # useSettings.ts (map settings, unit preferences, timezone), useLocations.ts,
    │   │                        # useForecast.ts (useAllWeather), useWindGrid.ts, useCurrentGrid.ts (240 h
    │   │                        # guard, abort, silent failure), useWaveGrid.ts, useMapExport.ts (capture &
    │   │                        # ranges), useBaseLayers.ts (bases, chart, seamarks & depth), useDataRefresh.ts,
    │   │                        # useModelAvailability.ts, useSlowLink.ts (Save-Data and 2G, SCRUM-520),
    │   │                        # useVisualViewport.ts (the shell fills the visible window, SCRUM-393),
    │   │                        # useWindowScrollPin.ts (holds the page at the top around the dialog, SCRUM-404),
    │   │                        # useLocalStorageState.ts, useLatest.ts, useOnline.ts (the browser's
    │   │                        # online state, SCRUM-522)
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
    │   │                        # clientInfo.ts (the layout line a feedback ticket carries), html.ts,
    │   │                        # geolocation.ts (startup position with its timeout)
    │   ├── vendor/              # The two shared tools, copied verbatim at their tags and pinned in tools.lock
    │   │                        # (SCRUM-652): copyable_version/ (the version badge and its report) and
    │   │                        # feedback/ (the dialog, its endpoint client and the attachment rules)
    │   ├── test/                # Shared Leaflet mock, fixtures, test setup, msw/ (the API handlers)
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

## REST API Reference

## REST API Reference

| Method   | Endpoint              | Description                                          |
| -------- | --------------------- | ---------------------------------------------------- |
| `GET`    | `/api/health`         | Liveness: the process answers, with the app version  |
| `GET`    | `/api/ready`          | Readiness: per-dependency status; 503 when the database or land mask is unavailable |
| `GET`    | `/api/config`         | Public frontend config: a server-side CARTO key when set, `feedback_enabled` and `google_satellite_enabled` |
| `GET`    | `/api/locations`      | List the saved locations (read-only: seeded at startup, or inserted directly) |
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
| `GET`    | `/api/feedback`       | Whether this deployment can file feedback, and which variables are missing when it cannot |
| `POST`   | `/api/feedback`       | File in-app feedback as a Jira issue, with up to 3 attachments (needs the Jira variables below; 503 otherwise) |
| `GET`    | `/docs`               | Interactive Swagger / OpenAPI documentation          |


What each route accepts, the `time` limits, the per-client rate limits, the readiness check and the
upstream failure modes are in [docs/api.md](docs/api.md).

---

## Documentation

- [docs/features.md](docs/features.md) — every feature: models, overlays, exports, quota handling
- [docs/api.md](docs/api.md) — route parameters, `time` limits, rate limits, upstream failures
- [docs/deployment.md](docs/deployment.md) — Docker, map keys, Litestream, Google Cloud Run, the Open-Meteo fallback
- [docs/development.md](docs/development.md) — local setup, tests, the CI checks, versioning, AI coding rules
- [docs/operations.md](docs/operations.md) — health checks, logs, monitoring and alerts for the deployed service
- [docs/product-requirements.md](docs/product-requirements.md) — the requirements record, one section per capability
- [docs/README.md](docs/README.md) — the documentation index
- [release-notes/](release-notes/) — release notes, one file per version
