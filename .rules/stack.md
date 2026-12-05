<!-- profile: python-react -->
<!-- coverage-gates: backend, frontend -->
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
`npm audit --audit-level=high`. Run every command CI runs before you push.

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

## Image

- The image is built from the lockfiles, scanned (Trivy; fixable HIGH and CRITICAL fail the build), runs
  as a non-root user, and a smoke test proves it answers on its health endpoint before the scan runs.
