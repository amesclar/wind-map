# chart-render

The pure chart maths wind-map and the race planner share (SCRUM-697). It is the second shared
package in this repository, after [weather-core](weather-core.md), and it follows the same rule:
one implementation, consumed by both applications, versioned by a tag.

## What it owns

| Module | What it decides |
| :--- | :--- |
| `windBarb.ts` | How a speed in knots becomes pennants, full barbs, half barbs or a calm circle (SCRUM-116) |
| `windColorScale.ts` | The colour stops, the legend ticks, the lookup table and the bilinear grid interpolation (SCRUM-123) |
| `currentTiers.ts` | The four current tiers, their chevron count and their legend ranges (SCRUM-99) |
| `waveTiers.ts` | The four wave tiers, their arrow size, their labels and the attribution text (SCRUM-234) |
| `units.ts` | `WindSpeedUnit`, `UnitSystem`, `knotsToUnit` and the speed-unit labels |

Every module takes plain numbers and those two unit enums. No application's `types.ts`, no React
component and no map library crosses the seam, which is why the planner can draw the same barbs on
its MapLibre course map and wind-map can keep drawing them on its Leaflet map and in the export.

## How wind-map consumes it

The app imports the TypeScript sources through one alias, declared in both places that resolve it:

- `frontend/vite.config.ts` maps `@chart-render` to `packages/chart-render/src`;
- `frontend/tsconfig.json` maps the same alias for `tsc`.

The frontend suite tests the maths through that alias — feather counts at 0, 5, 10 and 50 kt, the
colour stops and their interpolation, tier boundaries, and the legend labels. The screen is
unchanged by the move: the same functions produce the same SVG, colours and legends (SCRUM-697).

## How the planner consumes it

The planner copies the files at tag `chart-render-v0.1.0` into
`apps/web/src/vendor/chart-render/` and pins each copy's sha256 in its `tools.lock`, the mechanism
SCRUM-700 extended. Its pin test fails when a vendored file and the tag disagree, so the copy is
always the tagged bytes and a change here is a new tag rather than an edit there.

The tag names the same five files as the table above, under `packages/chart-render/src/`; that path
layout is the vendor contract.
