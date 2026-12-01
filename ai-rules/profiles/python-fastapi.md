<!-- profile: python-fastapi -->
# Stack profile: Python service with FastAPI

Supplies the commands the stack-blind rules leave to "your gates", for a Python service with a pinned
dependency set and a container image.

## Gates

```bash
ruff check . && ruff format --check .   # lint, security and formatting
pytest --cov                            # tests, backend threshold in .coveragerc
pip-audit -r requirements.txt            # runtime dependencies
pip-audit -r requirements-dev.txt         # test and lint tooling, audited too
```

Run every command CI runs before you push.

## Tests

- `pytest` and `pytest-asyncio`; tests in `tests/`, mirroring the application package.
- Mock every external network call, and use an in-memory or temporary database. A test never touches
  production state or a cache it shares with a running service.
- A contract test per endpoint, and a test per failure mode the endpoint documents.

## Dependencies

- `requirements.in` and `requirements-dev.in` are the sources; `requirements.txt` and
  `requirements-dev.txt` are compiled and pinned with `==` by `pip-compile`, never edited by hand.
- Compile in the same Python image the project ships.
- A test compares the compiled files with their sources, so a bot that edits a compiled file alone is
  rejected: edit the `.in` file and regenerate.

## Image

- The image is scanned (Trivy; fixable HIGH and CRITICAL fail the build) and runs as a non-root user.
- A smoke test proves the built image answers on its health endpoint before the scan runs.
