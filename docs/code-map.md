# Code map

The front page states the decisions and points here for the inventory. This page names every module
the documentation test expects to find, grouped by the directory that owns it: it is the tree the
README used to carry, which had grown to 112 of its 179 lines and 14,499 of a 15,000-byte limit
(SCRUM-835).

`git ls-files` is the truth; this page is the index a reader should not have to build by hand. Change
a module and its line here, as any other documentation.

## `backend/app`: the application itself

| Module | What it is |
| :--- | :--- |
| `config` | settings and timeouts; re-exports the catalogue and the limits |
| `database` | every table definition, versioned migrations (`PRAGMA user_version`) and the seed |
| `dependencies` | shared query parameters (model validation, timezone) |
| `feedback_settings` | the copied feedback tool's settings, read from this app's config |
| `limits` | grid size, request chunking and the marine horizons |
| `locations_repo` | data access for saved locations |
| `main` | the FastAPI application, `/api/health`, `/api/ready`, `/api/config` and the static server |
| `model_catalogue` | the selectable models, their horizons and publication clocks |
| `models` | the Pydantic schemas |
| `net` | the real client address behind the Cloud Run proxy |
| `open_meteo_config` | the configurable Open-Meteo bases and provider timeouts |
| `units` | unit conversions and cache-key rounding |

## `backend/app/routers`: the HTTP surface

The API endpoints, one module per subject: `currents`, `errors`, `geocode`, `grid`, `locations`,
`maps`, `quota`, `tides`, `waves`, `weather`. `errors` holds the failure helpers
every router shares; `maps` serves the Google Map Tiles session.

## `backend/app/services`: the work behind the routes

| Module | What it is |
| :--- | :--- |
| `currents_service` | the surface-current grid and the 240-hour point series |
| `forecast_cache` | the saved-location, point and grid-day caches |
| `forecast_parser` | pure parsing of an upstream reply |
| `geocode_service` | autocomplete for cities and coordinates |
| `google_maps` | Map Tiles sessions |
| `grid_box` | bounding-box maths |
| `grid_weather_cache` | the grid cache's SQLite read and write |
| `grid_weather_service` | the wind grid's fetch and assembly |
| `land_mask` | the bundled GLOBE 1 km land mask |
| `marine_grid` | the marine grid and point-series plumbing both share |
| `model_availability` | when a model's newest run published, and when the next is due |
| `model_info` | model run times and horizons |
| `nws` | the NOAA NDFD client |
| `nws_parser` | NOAA NDFD parsing |
| `open_meteo` | the shared HTTP client, its retries and the quota reset |
| `open_meteo_usage` | the calls spent today |
| `rate_limit` | the per-client limits on the upstream routes |
| `readiness` | `/api/ready`: database, land mask, replica and quota |
| `tide_service` | sea level at a point, with the nearest high and low |
| `time_window` | forecast-hour validation |
| `upstream` | the retry policy's import path, now provided by `weather-core` |
| `waves_service` | the wave grid and the 48-hour point series |
| `weather_service` | cache, fetch, parse, store |

## `frontend/src/components`: the screen

- The map and its overlays: `locationMarker`, `mapChartSources`, `mapGoogle`, `mapOverlays`,
  `mapTiles`, `seamapLayer`, `AutocompleteDropdown`, `CurrentOverlay`, `ForecastTimeSelector`,
  `MapLegend`, `MapView`, `Navbar`, `WaterCurrentChevron`, `WaveArrow`, `WaveOverlay`, `WindBarb`,
  `WindColorLegend`, `WindColorOverlay`, `WindOverlay`.
- The export dialog and its fields: `mapExportOptions`, `ExportFormatFields`, `ExportModeField`,
  `ExportRangeStatus`, `ExportTimesFields`, `MapExportControl`, `MapExportDialog`.
- The settings modal and its sections: `mapSettingsTheme`, `MapSettingsBaseMap`,
  `MapSettingsCartoKey`, `MapSettingsLayers`, `MapSettingsModal`, `mapSettingsControls`,
  `mapSettingsSchema`.
- The dialogs and notices App opens: `AppDialogs`, `MapNotices`, `OfflineNotice`,
  `PreferencesModal`, `QuotaWarningDialog`.

## `frontend/src/hooks`: what the page waits on

| Module | What it is |
| :--- | :--- |
| `useBaseLayers` | the bases, the paper chart, seamarks and depth |
| `useCurrentGrid` | the 240 h guard, abort and silent failure |
| `useDataRefresh` | the refresh poll |
| `useForecast` | `useAllWeather` |
| `useLatest` | the latest value in a ref |
| `useLocalStorageState` | state kept in storage |
| `useLocations` | the saved locations |
| `useMapExport` | capture and its ranges |
| `useMapInstance` | the Leaflet map, its zoom and the export registration |
| `useModelAvailability` | published runs and the next due |
| `useOnline` | the browser's online state |
| `useSavedLocationMarkers` | markers, fly-to and the pop-up tide |
| `useSettings` | map settings, unit preferences and timezone |
| `useSlowLink` | Save-Data and 2G |
| `useVisualViewport` | the shell fills the visible window |
| `useWaveGrid` | the wave grid |
| `useWindGrid` | the wind grid for the barb overlay |
| `useWindowScrollPin` | holds the page at the top around the dialog |

## `frontend/src/utils`: the pure helpers

| Module | What it is |
| :--- | :--- |
| `captureChrome` | the header, legend and footer |
| `captureDom` | tiles and the capture filter |
| `captureMap` | composition of the capture |
| `captureReadiness` | what an export waits for |
| `clientInfo` | the layout line a feedback ticket carries |
| `download` | encode and save |
| `exportRange` | range planning |
| `forecastWindow` | the selector's maths |
| `geolocation` | the startup position and its timeout |
| `html` | the HTML helpers |
| `mapExport` | the image header, legend and name |
| `pdfExport` | PDF page fitting |
| `popupPlacement` | where a pop-up opens |
| `preloadReload` | the preload-then-reload path |
| `rangeCapture` | the per-hour capture |
| `rangeOutput` | the ZIP and multi-page PDF |
| `refreshHint` | the refresh hint |
| `tideBlock` | the tide block in a pop-up |
| `units` | display formatting |

## `frontend/src/api`: the client

`client` is the typed API client: one `request()` helper, `ApiError`, and the quota parsing.
