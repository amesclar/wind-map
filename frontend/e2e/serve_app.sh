#!/usr/bin/env bash
# Starts the app under test (SCRUM-352). Prefers the project venv, because the system python on a
# developer machine is often older than the 3.11 the backend requires.
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${E2E_PYTHON:-}"
if [ -z "$PY" ]; then
  if [ -x ../.venv/bin/python ]; then PY=../.venv/bin/python; else PY=python3; fi
fi
exec "$PY" e2e/serve_app.py
