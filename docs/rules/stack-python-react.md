<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/stack.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Stack profile: Python backend and React frontend in one repository

Supplies the commands the stack-blind rules leave to "your gates", for one repository with a Python
backend and a React frontend.

## Gates

```bash
ruff check . && ruff format --check .          # Python lint, security and formatting
pytest --cov                                   # backend tests, threshold in .coveragerc
cd frontend && npm run lint && npm run typecheck && npm run test:coverage
```

When dependencies change, add `pip-audit -r requirements.txt`, `pip-audit -r requirements-dev.txt` and
`npm audit --audit-level=high`.

## Tests

- Backend: `pytest` and `pytest-asyncio`, tests in `tests/`, mirroring the application package. Mock
  every external network call and use an in-memory or temporary database; a test never touches
  production state or a shared cache.
- Frontend: Vitest and React Testing Library, tests beside the component as `.test.tsx` or
  `.spec.tsx`.
- A component that renders a map or another measured library needs the container or the canvas mocked,
  or the DOM measurement throws where a browser would not.
- The paths jsdom cannot reach — real tile rendering, canvas capture behind an export, downloads — go in
  a Playwright suite against the built app, served locally, with the network stubbed.

## Dependencies

- Backend: `requirements.in` and `requirements-dev.in` are the sources; the `.txt` files are compiled and
  pinned with `==` by `pip-compile` in the image's Python, never edited by hand. A test compares the
  compiled files with their sources.
- Frontend: `package.json` and its lockfile are the pins; install with the lockfile and audit the whole
  tree, development tooling included.

## Shared web tools

Two web surfaces every repository on this stack needs - a copyable version badge and a feedback dialog
with its router - are released in [`amesclar/repo-tools`](https://github.com/amesclar/repo-tools), and
this profile carries both halves. Copy them at their tags and pin the copy rather than writing the
feature again.

- **The copyable version badge** — `copyable_version`, tag `copyable-version-v0.1.0`. It shows
  `v<version>` beside the app title in the toolbar and copies that version with the client details a
  ticket needs: the timezone and the browser, plus any field the app supplies. The app passes the
  version it already displays (the one `VERSION` plus the commit hash compose) and its own fields, so
  the tool owns no version source.
- **The feedback dialog and its router** — `feedback`, tag `feedback-v0.1.0`. `web/` holds the
  control and the dialog: the control sits in the toolbar's upper right, beside the settings control,
  and its `aria-label` is `Send feedback`. `api/` holds the FastAPI router, mounted as
  `app.include_router(build_router(settings_loader=...))`, where the loader is this repository's
  wiring and nothing else: it hands the tool its tracker project key, its labels, its per-address and
  global caps, its request caps and its proxy rules. The tool owns the form rules, the attachments and
  the tracker write; the app's own fields (a map zoom, a record id) travel in the tool's `extra`
  object and land on the issue as their own lines. `GET /api/feedback` answers whether the deployment
  is configured, so the UI hides the control rather than offering a form that cannot work.
- **A copy is pinned, never edited.** Record `repo`, `tag`, `path` and `sha256` for every copied file
  in `tools.lock`, and make a CI step refetch the tagged file and compare the hash with it, so an edit
  without a tag bump fails review. Both tools' `README.md` carry the wiring each half needs, and
  `ONBOARDING.md` step 11 has the lock entry and the CI step.

## Image

- The image is built from the lockfiles, scanned (Trivy; fixable HIGH and CRITICAL fail the build), runs
  as a non-root user, and a smoke test proves it answers on its health endpoint before the scan runs.
