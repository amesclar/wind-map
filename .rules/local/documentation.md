# Documentation shape (this repository)

The core rules say documentation moves with the code. These are the paths and the format here.

- **`docs/product-requirements.md` is unnumbered `# ` sections in file order:** the requirement in prose,
  then its `+` implementation notes, each naming the ticket that added it. Keep that shape and exactly
  these titles, and keep each one on a single line so the documentation test can find it:
  - the request itself: `summary`, `weather data`, `map data`, `location`, `data presentation`;
  - one section per feature: `ocean currents`, `ocean waves`, `tides in the pop-ups`, `nautical seamarks`, `nautical paper chart`, `CHS chart`, `Seamap base style`, `B.C. depth context`, `satellite clouds`;
  - the cross-cutting sections: `data persistence`, `units`, `ui design`, `containerization`, `quality and security checks`, `access control`, `database replication`, `cloud infrastructure`, `self-hosted Open-Meteo fallback`, `shared weather layer`, `deployment`, `deployment trigger`, `versioning`, `git and code layout`, `testing and documentation`, `performance`.

  A new capability gets its own section in the matching group, not a new top-level group, and `pytest
  backend/tests/test_docs.py` fails when a `# ` heading is not in this list.
- **Where a document lives (SCRUM-362):** the README is the front page and stays under 15 KB: what the
  app is, the screenshot, the architecture map, the REST route table, a quick start and links. Detail
  goes to `docs/`: the feature walkthrough to `docs/features.md`, route parameters and limits to
  `docs/api.md`, running and hosting to `docs/deployment.md`, local setup, tests, CI and releases to
  `docs/development.md`, the deployed-service runbook to `docs/operations.md`, and the requirements
  record to `docs/product-requirements.md`. `docs/README.md` indexes the set, and every document it lists
  must be linked from it. Add a new page to that index rather than growing the README, and keep every
  relative link and image path resolving.
- **The documentation tests are the gate:** `pytest backend/tests/test_docs.py` checks the architecture
  map, the REST route table, the requirements section list, the documentation index, the README size and
  every relative link; `backend/tests/test_version.py` checks the version trail and
  `backend/tests/test_requirements_sync.py` the compiled pins.
