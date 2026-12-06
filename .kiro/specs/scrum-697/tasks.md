# SCRUM-697 — Tasks

## 1. Package

- [x] 1.1 Create `packages/chart-render/` with `package.json` (0.1.0, ESM, private) and a README
  naming the five source paths as the vendor contract.
- [x] 1.2 Move `windBarb.ts`, `windColorScale.ts`, `currentTiers.ts` and `waveTiers.ts` into
  `src/`; add `src/units.ts` with the two unit enums, `SPEED_UNIT_LABEL` and `knotsToUnit`.
- [x] 1.3 Point every import at the package through the `@chart-render` alias; delete the four old
  modules.
- [x] 1.4 Re-export `knotsToUnit` and `SPEED_UNIT_LABEL` from the app's `utils/units.ts` so the
  conversion exists once.

## 2. Tests

- [x] 2.1 Add `frontend/src/utils/windBarb.test.ts`: calm below 2 kt, half barb from 5, full barb
  at 10, pennants at 50 and 55, and the 110 kt two-pennant case.
- [x] 2.2 Keep the colour-stop, interpolation and tier-boundary assertions, now against the
  package.
- [x] 2.3 Frontend gates: `npm run lint`, `npm run typecheck`, `npm run test:coverage`.
- [x] 2.4 Backend gates unchanged but run: `ruff check .`, `ruff format --check .`, `pytest --cov`.

## 3. Documentation

- [x] 3.1 `docs/chart-render.md`; linked from `docs/README.md` and the README architecture map.
- [x] 3.2 A `+` implementation note under the requirements record's `shared weather layer`.
- [x] 3.3 This spec.

## 4. Release of the shared package

- [ ] 4.1 Merge the PR into `develop` and comment the merge hash on SCRUM-697.
- [ ] 4.2 Tag the merge commit `chart-render-v0.1.0` (annotated) and push the tag.
- [ ] 4.3 Comment the tag and the five pinned paths on SCRUM-697, so the planner half can add its
  `tools.lock` rows.

## 5. Not here

- [ ] 5.1 Planner vendoring and its pin test (SCRUM-700 supplies the mechanism).
- [ ] 5.2 MapLibre barb and chevron layers, display toggle and legend for the planner's course map.
