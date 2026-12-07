# SCRUM-717 — Tasks

## 1. The page

- [x] 1.1 Add "What the package owns, and what it forbids" and "Where a rule lives" to
  `docs/weather-core.md`.
- [x] 1.2 Add "Who owns the source list", naming each application as the owner and the planner's
  `docs/weather-sources.md` as the planner's page.
- [x] 1.3 Add "Which policy each application keeps", including the two Open-Meteo clients.
- [x] 1.4 Add "How a pin bump is done", naming both consumers and their pin mechanics.

## 2. Verification

- [x] 2.1 `python -m pytest backend/tests/test_docs.py` passes; `docs/README.md` still indexes the
  page and no relative link points at nothing.
- [x] 2.2 `ruff check .`, `ruff format --check .` and `pytest --cov` exit 0.

## 3. Delivery

- [ ] 3.1 Open the pull request into `develop`, merge it once every check is green, and comment
  the merge hash on SCRUM-717.
- [ ] 3.2 Comment on SCRUM-699 that wind-map's half of the seam page is in place.

## 4. Not here

- [ ] 4.1 The planner's page and ADR 0003 (the planner's half of SCRUM-699).
- [ ] 4.2 A link to ADR 0003 while it does not exist.
