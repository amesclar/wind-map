# SCRUM-697 — Share the pure chart maths and draw barbs and chevrons on the planner's course map

## Goal

The race plan becomes readable against the weather it was planned for. The maths behind that —
wind barbs, the wind colour scale, current tiers and wave tiers — is one implementation, written
and tested in wind-map, and both applications consume it.

This spec covers the wind-map half of the ticket: the package and its tag. The planner's vendoring,
MapLibre layers and display toggle are the remaining half of the same ticket, in the planner's
repository.

## Scope boundary

Moves into `packages/chart-render/`: `windBarb.ts`, `windColorScale.ts`, `currentTiers.ts`,
`waveTiers.ts`, plus one `units.ts` that owns the two unit enums and the knot conversion so no
application's `types.ts` crosses the seam.

Stays in wind-map: every React component and SVG, the Leaflet layers, the export capture, the map's
measurements, and the app's own `types.ts` and formatting helpers (which re-export the package's
unit conversion).

Out of scope here: the planner's `apps/web/src/vendor/chart-render/` copy, its `tools.lock` rows and
pin test (the other half of SCRUM-697), the MapLibre layer code, the display toggle and the legend
placement. Tags: `chart-render-v0.1.0` from this branch's merge commit.

## Requirements

### 1. The package exists and is the only implementation

- 1.1 WHEN the change is complete THEN `packages/chart-render/src/` shall hold `units.ts`,
  `windBarb.ts`, `windColorScale.ts`, `currentTiers.ts` and `waveTiers.ts`, and the previous copies
  under `frontend/src/utils/` shall be gone.
- 1.2 The package modules shall import only each other, take plain numbers and the package's
  `WindSpeedUnit` / `UnitSystem` enums, and import no application module, React component, map
  library or DOM API.
- 1.3 The package shall declare `version = 0.1.0` and a README naming the five module paths as the
  vendor contract.

### 2. wind-map consumes it with no observable change

- 2.1 WHEN the frontend builds THEN `@chart-render/*` shall resolve through the alias in
  `frontend/vite.config.ts` and the `paths` entry in `frontend/tsconfig.json`.
- 2.2 The map, the legends, the pop-ups and the PNG export shall draw the same barbs, colours,
  chevrons and arrows as before the move; no test assertion about a drawing changes.
- 2.3 The app's `utils/units.ts` shall re-export `knotsToUnit` and `SPEED_UNIT_LABEL` from the
  package rather than keeping a second copy of the conversion.

### 3. The maths is tested, the canvas is not

- 3.1 The frontend suite shall cover `barbFeatures` at 0, 5, 10 and 50 kt, the calm boundary at
  2 kt, each colour stop and an interpolation between stops, and every current and wave tier
  boundary.
- 3.2 The frontend gates (`lint`, `typecheck`, `test:coverage`) shall exit 0 with the existing
  thresholds.

### 4. The tag is what the planner pins

- 4.1 WHEN the branch merges THEN an annotated tag `chart-render-v0.1.0` shall point at the merge
  commit on `develop`.
- 4.2 `raw.githubusercontent.com/amesclar/wind-map/chart-render-v0.1.0/packages/chart-render/src/<file>`
  shall return each pinned file, so the planner's `tools.lock` can carry its sha256.
