# SCRUM-697 — Design

## Shape

```
packages/chart-render/
├── package.json          # @amesclar/chart-render 0.1.0, private, ESM, no build step
├── README.md             # module table, consumers, tag and vendor path contract
└── src/
    ├── units.ts          # WindSpeedUnit, UnitSystem, SPEED_UNIT_LABEL, knotsToUnit
    ├── windBarb.ts       # barbFeatures
    ├── windColorScale.ts # COLOR_STOPS, legend ticks, LUT, grid interpolation
    ├── currentTiers.ts   # CURRENT_TIERS, currentTier, tierRangeLabel
    └── waveTiers.ts      # WAVE_TIERS, waveTier, waveRangeLabel, formatWaveHeight
```

The package ships TypeScript sources, not a build. Both consumers compile them themselves: Vite
and Vitest resolve them through an alias in wind-map, and the planner copies the files into its own
tree. A build step would add a second artefact whose bytes could differ from the tagged sources,
which is exactly what the sha256 pin exists to prevent.

## The units seam

The four modules used two app types: `WindSpeedUnit` and `UnitSystem`. Both are three-literal
unions in `frontend/src/types.ts`, so `units.ts` declares the same unions in the package. The app's
types remain assignable to them, and the app's `utils/units.ts` imports and re-exports
`knotsToUnit` and `SPEED_UNIT_LABEL`, so the pop-ups and the colour scale use one conversion.

`currentTiers.ts` and `windColorScale.ts` import `knotsToUnit` from `./units`; `waveTiers.ts`
imports only the `UnitSystem` type; `windBarb.ts` imports nothing. That is the whole dependency
graph, and it has no cycle.

## Consumption

wind-map:

- `frontend/vite.config.ts`: `resolve.alias['@chart-render']` is
  `fileURLToPath(new URL('../packages/chart-render/src', import.meta.url))`. Vitest merges this
  config, so the tests resolve the same alias.
- `frontend/tsconfig.json`: `baseUrl: "."` and
  `paths: { "@chart-render/*": ["../packages/chart-render/src/*"] }`. `tsc` follows the alias in
  the app, and `tsconfig.test.json` inherits it.
- The 18 app files that imported the old `frontend/src/utils/` modules now import the package; the
  four old files are deleted.
- Coverage keeps its `src/**` denominator: the package is shared code, tested by the app suite, and
  is not part of the app's own coverage floor. The floor numbers do not change (the measured
  coverage rises because the moved, well-covered modules leave the app denominator).

The planner (the other half of the ticket) adds one `tools.lock` entry per file with
`repo: amesclar/wind-map`, `tag: chart-render-v0.1.0`, the `packages/chart-render/src/<file>` path
and its sha256, then copies the file into `apps/web/src/vendor/chart-render/`. Its existing pin test
does the rest.

## Test strategy

The maths is pure, so the existing frontend tests move with the imports and keep their assertions.
One test is new: `frontend/src/utils/windBarb.test.ts` covers the feather convention at 0, 5, 10,
50 and 55 kt and the calm boundary at 2 kt. The contrast test in `currentTiers.test.ts` stays in
the app because it uses the overlay's opacity constants, which are app rendering choices rather
than shared maths.

No canvas assertion is added: jsdom has no WebGL, and a person checks the drawing in a browser.
