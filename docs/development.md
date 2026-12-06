# Development, testing and releasing

Local setup, the test suites, the CI checks, the release process and the rules an AI assistant
follows in this repository. Deployment is in [deployment.md](deployment.md).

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
   pip install -e ./packages/weather-core
   ```
   (`requirements.txt` holds pinned runtime dependencies only and is what the Docker image installs; `requirements-dev.txt` adds the pinned test tools. The editable install puts the shared weather package on the path for `uvicorn`; `pytest` also finds it through `pytest.ini`, so the backend suite runs without it.)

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

#### Shared weather package
`packages/weather-core/` is the transport, parsing and policy wind-map shares with the race planner (SCRUM-692); [weather-core.md](weather-core.md) is the seam and the layout. Its suite runs on its own, and CI runs it on Python 3.12 and 3.15:
```bash
pytest packages/weather-core/tests
```
The extraction is gated by the five goldens in `backend/tests/fixtures/parity/`; `pytest backend/tests/test_weather_parity.py` fails on any difference, and `UPDATE_PARITY=1` regenerates them deliberately.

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

The rules are layered under `.rules/`: the stack-neutral core vendored byte-identical from the shared `ai-rules` upstream at the tag `rules.json` pins, the `python-react` profile that supplies the gate commands, the development group's rules and the rules only this repository needs. `rules.json` is the state of the copy; the upstream is published at https://github.com/amesclar/ai-rules, and `sync` clones the tag that names. There is no copy of the upstream in this tree: a rule changes upstream, arrives here as a pinned tag, and another group copies the repository rather than a directory. `python scripts/rules.py render` writes every generated file, and none of them may be edited by hand: a pytest test fails when one is stale.

- **`AGENTS.md`** (Freebuff and Codebuff): the complete rule body. Freebuff reads up to 64,000 characters, so there is no byte budget and no second tier.
- **`GEMINI.md` and `.config/antigravity/instructions.md`** (Antigravity): the same complete body.
- **`.freebuff/rules.md`** (Freebuff): the same body plus the workflow inventory — the skills in `.agents/skills/` and the Kiro post-task hook.
- **`.kiro/steering/00-project-rules.md`** (Kiro): the same body, because Kiro reads nothing outside `.kiro/steering/`.

To change a rule, edit the layer it belongs to — `.rules/local/` for this repository — run `python scripts/rules.py render`, and commit the source change with the regenerated files. `python scripts/rules.py check` is the gate, and it also fails on a hand-edited vendored file, an override upstream did not open, a parameter below its floor and a stack with no profile. Pinning a new upstream tag is `python scripts/rules.py sync vX.Y.Z`; the copy, pin and override protocol is that repository's `README.md`, and the step-by-step onboarding is its `ONBOARDING.md`.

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
- Documentation — every production module, API route and architecture-tree path named in the README, every `# ` section of `docs/product-requirements.md` listed in the documentation rule, and every relative link in the README and `docs/` resolving (`backend/tests/test_docs.py`), plus the generated AI rule files (`test_ai_rules_sync.py`)
- Open-Meteo retries, `Retry-After` handling and the quota 503 with its reset time

Frontend test suite coverage includes:
- Wind barb SVG generation (feather counts, pennants, calm circles, direction encoding, temperature color, label rendering)
- Grid wind barb SVG and marker icons (temperature color with green fallback, barb counts by speed, calm circle, rotation, selected highlight ring)
- Barb pop-up values in the chosen units, and the barb highlight clearing when a saved location is picked
- Forecast window maths (steps, day marks, labels) and the selector's presets, read-only track, arrows, keyboard, Now and play behaviour with the model metadata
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

### Frontend API mocks (SCRUM-365)

The API is mocked at the request layer with MSW, so tests exercise the real `src/api/client.ts` instead of stubbing `fetch` or the client module with hand-built responses.

- `frontend/src/test/msw/handlers.ts` holds the default handlers, one per backend router: grid, currents, waves, tides, geocode, weather (point, all, single, models, availability), config, health, quota, locations, feedback and the Google map session. Payloads use the shapes checked in `frontend/src/types.ts`, built with the `src/test/fixtures.ts` builders where one exists.
- `frontend/src/test/msw/server.ts` creates the shared server; `src/test/setup.ts` starts it for every file and resets the handlers after each test, so an unhandled route fails the test rather than reaching the network.
- A test overrides only the route it is about: `server.use(http.get('*/api/weather/grid', () => HttpResponse.json({ detail: 'Bad Gateway' }, { status: 502 })))`. `HttpResponse.error()` stands in for a network failure, and `delay()` holds a response open for an abort test.
- What the client sent is read from the server's event stream (`server.events.on('request:start', …)`), which replaces assertions on a `fetch` spy.
- `frontend/src/test/leafletMock.ts` stays: MSW replaces request mocking, not the map surface.

### End-to-end smoke suite (SCRUM-352)

`frontend/e2e/` holds a Playwright suite (chromium only) that runs against the built app in a real
browser, covering what jsdom cannot: real Leaflet marker rendering, the forecast-hour redraw, the
canvas capture behind PNG export, the export restrictions per base map, and the quota warning.

```bash
cd frontend && npm run e2e        # npm run build, then playwright test
cd frontend && npm run e2e:ui     # interactive runner while writing a spec
```

- `frontend/playwright.config.ts` declares `permissions: []`: no spec needs a browser permission,
  and the app's startup geolocation therefore takes its denied path every time (SCRUM-516). It
  starts `frontend/e2e/serve_app.py` through `e2e/serve_app.sh`
  (which prefers the project's `.venv`). The script serves `frontend/dist` and the real API with
  uvicorn, on a throwaway SQLite database, with Open-Meteo replaced by an in-process stub
  (`e2e/open_meteo_stub.py`) whose hourly values rise with the hour so the redraw is observable.
  Its window follows the request rather than the clock: a forecast-hour grid request gets the UTC
  days it names, and everything else rolls forward from the current hour, so the suite passes at
  any time of day instead of running out of hours after 23:00 UTC (SCRUM-397). Nothing reaches the
  network.
- Specs live beside it: `map.spec.ts` (barbs, colour legend, forecast-hour redraw), `export.spec.ts`
  (PNG download and name, OpenStreetMap range restriction, Google Satellite disabled, both modes on
  Esri Satellite), `clouds.spec.ts` (the satellite clouds in the exported image, with nowCOAST and the
  base tiles stubbed to known flat colours so a solid grey sheet or an invisible fade fails on the
  decoded pixels, SCRUM-510),
  `quota.spec.ts` (the 503 warning and its dismissal).
- On failure Playwright keeps a trace and a screenshot under `frontend/test-results/`; the CI job
  `E2E (Playwright, chromium)` uploads them as `playwright-artifacts`. The job is non-blocking until
  the suite has a stable history, so it also writes its outcome and failing specs into the run's
  **Summary** tab (SCRUM-425) — that is where a red E2E is read, because the red tile cannot stop a
  merge by itself.

### Refreshing the README screenshot (SCRUM-504)

`docs/screenshot.png` is the image on the front page. Regenerate it from the running container rather
than capturing by hand, and do it when the interface changes for a release rather than routinely:

```bash
cd frontend && npm run screenshot
```

`frontend/scripts/screenshot.mjs` drives headless Chromium at 1600 x 814 against
`http://localhost:5005`, presets the stored layer settings so the wind colour gradient and barbs are
on (the gradient is off by default, SCRUM-124), removes `navigator.geolocation` before the app starts
so the capture never asks for the permission and frames the Oak Harbor fallback instead of waiting
out the 4 s startup position (SCRUM-516), waits for the grid response and for tiles to paint, then
writes `docs/screenshot.png`. The container must be running
(`./scripts/rebuild-container.sh`) and Playwright's Chromium installed (`npx playwright install
chromium`); the E2E suite needs both already. `SCREENSHOT_URL`, `SCREENSHOT_OUTPUT` and
`SCREENSHOT_SETTLE_MS` override the defaults.

It is a release-time refresh, not a per-change one: a capture makes no upstream calls when the
current hour's grid is already in the cache and one grid fetch when it is not, so repeating it
within the hour is free but every fresh capture spends Open-Meteo budget the app needs.

## Quality and Security Checks

GitHub Actions runs these on every pull request to `develop` or `master` and on pushes to those branches (`.github/workflows/`):

| Check | What it does | Run locally |
| :--- | :--- | :--- |
| Ruff | Python lint, including security and `UP` pyupgrade rules, and formatting (`ruff.toml`) | `ruff check . && ruff format --check .` |
| pytest coverage | Backend tests; fails below the threshold in `.coveragerc` | `pytest --cov` |
| pip-audit | Known vulnerabilities in `requirements.txt`, and in `requirements-dev.txt` for the test and lint tooling (SCRUM-419) | `pip-audit -r requirements.txt && pip-audit -r requirements-dev.txt` |
| ESLint, `tsc` | Frontend lint and type-check | `cd frontend && npm run lint && npm run typecheck` |
| Vitest coverage | Frontend tests; fails below the thresholds in `frontend/vitest.config.ts` | `cd frontend && npm run test:coverage` |
| `npm audit` | Fails on high or critical advisories in every dependency, dev tooling included (SCRUM-419) | `cd frontend && npm audit --audit-level=high` |
| Docker build, smoke test, Trivy | Builds the image, checks `/api/health`, fails on fixable HIGH or CRITICAL vulnerabilities | `docker build -t wind-map:ci .` |
| CodeQL | Static analysis for Python and JavaScript/TypeScript (also weekly) | runs on GitHub |
| Dependabot | Weekly update PRs for pip, npm, Docker and GitHub Actions (target `develop`) | runs on GitHub |

Coverage floors are 97% for the backend (`.coveragerc`) and 94% statements / 87% branches / 93% functions / 96% lines for the frontend (`frontend/vitest.config.ts`), each at the measured baseline rounded down (SCRUM-349). They ratchet up with the release that lifts the baseline and come down only with a linked ticket that says why, so CI fails on a real drop instead of tolerating one.

Ruff enforces lint and formatting: `ruff check .` includes the `UP` pyupgrade rules, and `ruff format --check .` fails on unformatted Python. Both run in CI. The formatting-only commit is listed in `.git-blame-ignore-revs`, so `git blame` skips it once that file is configured in your clone (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).

### Known non-blocking checks (SCRUM-425)

A finding that cannot stop a merge still has to be visible, so every tolerated one is listed here with
why it is tolerated, its ticket and what ends the exception. Only the E2E job annotates a run: it
writes its own row into the **Summary** tab, since `continue-on-error` keeps a failure out of the run's
conclusion. Severity floors get this table instead of a comment on every pull request, because a bot
comment on every run goes stale and trains people to ignore it. A red E2E is still a stop: the merge
rule says every check passes, E2E included, even though branch protection cannot require it yet.

| Check | Why it does not block | Ticket | Exit criterion |
| :--- | :--- | :--- | :--- |
| `E2E (Playwright, chromium)` | Non-blocking until the suite has a stable green history, so one flaky smoke run does not hold up a merge | SCRUM-352 | A stable green history: remove `continue-on-error` and require the job in branch protection |
| `npm audit` below high severity | `--audit-level=high` stops at high and critical; most lower findings have no released fix, and a permanently red gate is worse than a documented floor | SCRUM-419 | None: the floor is policy. A fixable high or critical fails CI, and Dependabot files the rest weekly |
| Trivy findings with no fix | `ignore-unfixed: true` reports only what can be acted on today, so an unfixed HIGH or CRITICAL is not a build failure | SCRUM-108 | None: the scan fails as soon as a fix is published and the image is rebuilt |
