<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/local/documentation.md and .rules/prose/documentation.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Documentation shape (this repository)

The core rules say documentation moves with the code. These are the paths and the shape here.

- **`docs/product-requirements.md` is unnumbered `# ` sections in file order:** the requirement in prose,
  then its `+` implementation notes, each naming the ticket that added it. A new capability joins the
  matching group as a new section rather than adding a group, and `pytest backend/tests/test_docs.py`
  fails when a `# ` heading is not one of the titles it asserts - the test holds the list, so the titles
  are corrected there and the page follows.
- **The README is the front page and stays under 15 KB:** what the app is, the screenshot, the
  architecture map, the REST route table, a quick start and links. Detail goes to `docs/`, which
  `docs/README.md` indexes; every document listed there is linked from it, and every relative link and
  image path resolves.
- **The documentation tests are the gate:** `pytest backend/tests/test_docs.py` holds the page shape,
  the index, the README size and every relative link; `backend/tests/test_version.py` the version trail
  and `backend/tests/test_requirements_sync.py` the compiled pins.

## How it works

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
