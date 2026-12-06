# chart-render

The pure chart maths wind-map and the race planner share (SCRUM-697): how a wind barb is
feathered, the wind colour scale and its legend, and the current and wave tier tables. Every
module takes plain numbers and the unit enums below; no application's `types.ts` crosses the seam.

| Module | What it owns |
| :--- | :--- |
| `src/windBarb.ts` | `barbFeatures`: pennants, full barbs and half barbs from a speed in knots |
| `src/windColorScale.ts` | `COLOR_STOPS`, `legendTicks`, `buildWindColorScale`, the colour lookup and grid interpolation |
| `src/currentTiers.ts` | `CURRENT_TIERS`, `currentTier`, `tierRangeLabel` and the chevron outline |
| `src/waveTiers.ts` | `WAVE_TIERS`, `waveTier`, `waveRangeLabel`, `formatWaveHeight` and the attribution |
| `src/units.ts` | `WindSpeedUnit`, `UnitSystem`, `knotsToUnit` and the speed-unit labels |

Nothing here touches the DOM, a map library or a React component, so the same code runs in
wind-map's map and export and in the planner's MapLibre course map.

## Consuming it

wind-map imports the TypeScript sources through the `@chart-render` alias in
`frontend/tsconfig.json` and `frontend/vite.config.ts`, and its frontend suite tests the maths.

The race planner vendors the files at tag `chart-render-v0.1.0` into
`apps/web/src/vendor/chart-render/`, with each file's sha256 in its `tools.lock`; the pin test fails
when a copy and the tag disagree. The vendor script fetches a file by repository, tag and path, so
the paths above are the contract:

```
packages/chart-render/src/units.ts
packages/chart-render/src/windBarb.ts
packages/chart-render/src/windColorScale.ts
packages/chart-render/src/currentTiers.ts
packages/chart-render/src/waveTiers.ts
```

A change to one of them is a new tag, not an edit in the consuming repository.
