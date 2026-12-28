# Wind Map 🌬️🗺️

A standalone, minimalist dark-mode application that displays live weather forecasts and meteorological wind barbs on an interactive map.

Built with **FastAPI (Python 3.14)** on the backend and **React + Vite + Leaflet + TailwindCSS** on the frontend, packaged in a self-contained multi-stage Docker container.

![Wind Map showing wind barbs and the wind colour gradient over Puget Sound](docs/screenshot.png)

*Wind grid barbs, temperature-coloured barbs, the wind colour gradient and the forecast time selector over Puget Sound.*

---

## Quick start

```bash
zsh -ic './scripts/rebuild-container.sh'
```

The script builds the `wind-map` image, replaces any existing `wind-map` container, keeps the saved
data in the `wind_data` volume, forwards your `CARTO_API_KEY` and Jira feedback variables from the
shell, and waits for `/api/health`. Open **[http://localhost:5005](http://localhost:5005)**.

If a `wind-map` container already exists, do not run `docker run --name wind-map`: start it with
`docker start wind-map`, or remove it first with `docker rm -f wind-map`. Manual `docker run`
commands and optional settings are in [docs/deployment.md](docs/deployment.md).

---

## Architecture

Six decisions; each names the page that owns its detail.

- **One container serves the API and the page.** A multi-stage build compiles the Vite bundle, then an
  Alpine image runs FastAPI, which answers `/api/*` and serves the built single page. It deploys as one
  Cloud Run service from `cloudbuild.yaml`, and `/api/ready` reports each dependency — the database,
  the land mask, the Litestream replica and the Open-Meteo quota — rather than a bare `200`
  ([docs/deployment.md](docs/deployment.md), [docs/operations.md](docs/operations.md)).
- **SQLite is the whole store, and its replica is the backup.** Every table lives in
  `/app/data/wind_map.db` behind versioned migrations, and the container's entrypoint restores from
  the GCS replica before the app starts ([docs/deployment.md](docs/deployment.md)).
- **Cache before fetch, and spend is capped.** A saved location, a point and a grid-day each have
  their own cache in the same database, so a repeated request never bills Open-Meteo twice; the quota
  is counted and shown, per-client limits guard the upstream routes, and a self-hosted fallback can
  take over when the free tier runs dry ([docs/api.md](docs/api.md), [docs/deployment.md](docs/deployment.md)).
- **Two shared packages, consumed and never forked.** `packages/weather-core` holds transport,
  providers, policy and cache behind a `Profile` seam, and `packages/chart-render` the barb, colour-scale
  and tier maths; this app and sailboat-race-routing consume them, so neither may learn a wind-map route
  or a React type ([docs/weather-core.md](docs/weather-core.md), [docs/chart-render.md](docs/chart-render.md)).
- **A copied tool arrives at a tag, not by hand.** `feedback/` and `frontend/src/vendor/` are verbatim
  copies pinned in `tools.lock` with their sha256, and a workflow refetches each at its tag rather than
  letting a local edit drift ([tools.lock](tools.lock)).
- **No accounts, and no key in the browser.** Saved locations are public and read-only — seeded at
  startup or inserted directly — while the CARTO, Google and NOAA credentials stay in the server's
  configuration; `/api/config` hands out a description of what is enabled, not the secrets
  ([docs/api.md](docs/api.md), [docs/deployment.md](docs/deployment.md)).

## Layout

Top level only; each directory's own README or `docs/` owns the detail, and
[docs/code-map.md](docs/code-map.md) names every module the documentation test expects to find.

```
wind-map/
├── backend/            FastAPI service: app/ (routers, services, migrations) and the pytest suite
├── frontend/           React, Vite, Leaflet and Tailwind: components, hooks, utils, the typed api client
├── packages/           weather-core and chart-render, shared with sailboat-race-routing
├── docs/               every long document, indexed in docs/README.md
├── feedback/           the feedback tool copied at feedback-v0.2.1 (api/), pinned in tools.lock
├── release-notes/      one notes file per release (x-x-x.md)
├── scripts/            container rebuild, rules render, Jira writes, GCP provisioning, land mask, entrypoint
├── .rules/             AI coding rules: vendored core, stack profile, group and local layers
├── .kiro/steering/     the generated Kiro copy of the rules
├── Dockerfile          multi-stage build: Node bundle, then Python dependencies, then an Alpine runtime
├── cloudbuild.yaml     native amd64 image for the manual Cloud Run deploy
├── litestream.yml      one GCS replica of /app/data/wind_map.db
├── requirements.in     pinned runtime dependencies (pip-compile), with requirements-dev.in for tests
├── VERSION             release version, shown in the navbar and /api/health
├── rules.json          pinned upstream tag, stack, parameters, targets and overrides
└── tools.lock          every copied tool: repo, tag, path and sha256; tools-pin.yml refetches them
```

---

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
- [docs/code-map.md](docs/code-map.md) — every module the documentation test expects to find, by directory
- [docs/README.md](docs/README.md) — the documentation index
- [release-notes/](release-notes/) — release notes, one file per version
