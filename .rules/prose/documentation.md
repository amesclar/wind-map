# Documentation shape (this repository)

(SCRUM-362) The front page is the README and the detail lives in `docs/`, one page per subject rather
than a growing README: the feature walkthrough to `docs/features.md`, route parameters and limits to
`docs/api.md`, running and hosting to `docs/deployment.md`, local setup, tests, CI and releases to
`docs/development.md`, the deployed-service runbook to `docs/operations.md`, and the requirements record
to `docs/product-requirements.md`.

`docs/product-requirements.md` holds one unnumbered `# ` section per requirement, grouped, and the titles
the documentation test asserts are:

- the request itself: `summary`, `weather data`, `map data`, `location`, `data presentation`;
- one section per feature: `ocean currents`, `ocean waves`, `tides in the pop-ups`, `nautical seamarks`,
  `nautical paper chart`, `CHS chart`, `Seamap base style`, `B.C. depth context`, `satellite clouds`;
- the cross-cutting sections: `data persistence`, `units`, `ui design`, `containerization`,
  `quality and security checks`, `access control`, `database replication`, `cloud infrastructure`,
  `self-hosted Open-Meteo fallback`, `shared weather layer`, `deployment`, `deployment trigger`,
  `versioning`, `git and code layout`, `testing and documentation`, `performance`.

Keep each heading on a single line so the test can find it. The list lives here rather than in the rule
because it is reference data an agent does not need while changing code; the failure the test prints
names the heading it did not expect, which is the moment the list matters.
