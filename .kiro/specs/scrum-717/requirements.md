# SCRUM-717 — Write the weather-core seam page in wind-map's docs, including who owns the source list

## Goal

A reader in wind-map can answer "where does this weather rule live?" from one page, and SCRUM-688
and SCRUM-699 get the sentence they were waiting on: the source list belongs to each application,
not to the package.

## Scope boundary

Extends the existing `docs/weather-core.md`, which is already the seam page and is already in the
docs index. No new page, no new route, no code change.

Out of scope: the planner's half of SCRUM-699 (its ADR 0003 and its own page), and any edit under
`sailboat-race-routing`.

## Requirements

### 1. The page answers ownership, location and policy

- 1.1 The page shall list what the package owns and what it forbids, including routes, database
  files, deploy configuration, domain code, one application's station list or thresholds, and a
  provider choice made for both applications.
- 1.2 The page shall map a rule to its home — transport/retry, provider parsing, which sources to
  ask, cache lifetime, response shape, chart drawing — so a reader can place a new rule without
  reading the package.
- 1.3 The page shall name the policy each application keeps: the planner's five CO-OPS stations
  and bins, radii, model choice and window rules; wind-map's model list, Marine layers, grid
  density, land mask and caches; and the fact that two services are two Open-Meteo clients whose
  budgets cannot be merged.

### 2. The source list has one named owner

- 2.1 The page shall state that each application owns its own source list, that the package owns
  the parser rather than the table, and that the planner's `docs/weather-sources.md` is the
  planner's page, edited by the planner.

### 3. The pin bump is written down

- 3.1 The page shall give the order — change and tests, merge, tag the merge commit, bump the
  consumer, run its gates, one pull request per consumer — and name both consumers and where each
  pins (`subdirectory=packages/weather-core` for wind-map's own package job, the git tag with
  `#subdirectory=packages/weather-core` and `uv.lock` for the planner).

### 4. Documentation gates stay green

- 4.1 `docs/README.md` shall still index the page and every relative link shall resolve.
- 4.2 The planner's ADR 0003 shall be named and linked once it exists; naming it without a link is
  correct while it does not.
