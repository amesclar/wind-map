# SCRUM-717 — Design

## Where it goes

`docs/weather-core.md` already holds the seam, the layout, wind-map's consumption and the marine
providers, and `docs/README.md` already indexes it. The ticket allows "the page wind-map's docs
index already has room for", so the page grows instead of a second page being added; a reader
looking for "where is this rule" starts from the page that already explains the package.

New sections, placed after "How wind-map consumes it":

| Section | Answers |
| :--- | :--- |
| What the package owns, and what it forbids | The boundary, as two lists |
| Where a rule lives | The one-table shortcut from a question to a module or an application |
| Who owns the source list | The decision SCRUM-688 waits on |
| Which policy each application keeps | The provider policy that deliberately stayed out |
| How a pin bump is done | The order, the two consumers and where each pins |

## The decisions written down

- **Source list:** each application owns its own. The catalogue *type* is shared; the model list,
  the station list and the verdicts are not. The planner's `docs/weather-sources.md` is therefore
  the planner's page and the planner edits it.
- **Two clients:** wind-map and the planner reach Open-Meteo separately, with their own rate-limit
  tokens and spend counters. The package shares the transport policy, not the budget.
- **Tagging:** a tag is cut on the `develop` merge commit, never on a branch commit, and the two
  consumers pin differently (wind-map installs the package in CI; the planner pins the tag in
  `pyproject.toml` with `uv.lock` recording the commit).
- **ADR 0003:** it belongs to the planner and does not exist yet, so the page names it without a
  link; `backend/tests/test_docs.py` fails on a link to nothing, and the ticket says to link it
  once it exists.

## Verification

`backend/tests/test_docs.py` covers the documentation index, relative links, the requirements
headings and the README size; the change touches none of those relationships. Run the backend gates
and the package suite, and no frontend file is touched.
