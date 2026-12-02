# SCRUM-499 — Tasks

- [x] 1. Add the GOES WMS configuration
  - `cloudLayerConfig()` with the URL, layer name, `image/png`, `transparent: true`, version 1.3.0,
    `crs: L.CRS.EPSG3857`, the nowCOAST attribution, `cloudPane`, opacity 0.6 and `crossOrigin`.
  - Re-export the names from `mapTiles.ts`.
  - _Requirements: 2.1_
  - _Files: frontend/src/components/mapOverlays.ts, frontend/src/components/mapTiles.ts_

- [x] 2. Persist the toggle
  - `STORAGE_KEYS.clouds` = `map_satellite_clouds_visible`, parsed strictly and off by default.
  - _Requirements: 1.1, 1.3, 1.4_
  - _Files: frontend/src/constants.ts, frontend/src/hooks/useSettings.ts_

- [x] 3. Mount and remove the layer
  - The `cloudPane` at z-index 207, `pointer-events: none`, the layer on toggle on, removal on
    toggle off, and one console error per mount on `tileerror`.
  - _Requirements: 2.2, 2.3, 4.1, 4.2, 4.3_
  - _Files: frontend/src/hooks/useBaseLayers.ts, frontend/src/components/MapView.tsx_

- [x] 4. Add the Map Settings row and the wiring
  - The "Satellite Clouds" section, the row with the NOAA note and circle-i, and the props through
    `MapSettingsModal`, `AppDialogs` and `App`.
  - _Requirements: 1.2, 3.1_
  - _Files: frontend/src/components/mapSettingsSchema.tsx, MapSettingsModal.tsx, AppDialogs.tsx, App.tsx_

- [x] 5. Credit the overlay in the export
  - `clouds` in `buildExportFooter`, fed by `cloudsVisible` in `useMapExport`.
  - _Requirements: 3.2, 3.3_
  - _Files: frontend/src/utils/mapExport.ts, frontend/src/hooks/useMapExport.ts_

- [x] 6. Test the configuration, the toggle, the mount, the failure and the credit
  - Unit tests for `cloudLayerConfig`, the persistence and strict parsing, the settings row, the
    pane/layer lifecycle with the failure path, and the footer credit.
  - _Requirements: 1.x, 2.x, 3.2, 3.3, 4.x_
  - _Files: frontend/src/components/mapTiles.test.ts, MapView.bases.test.tsx,
    MapSettingsModal.layers.test.tsx, frontend/src/hooks/useSettings.test.ts,
    frontend/src/utils/mapExport.test.ts_

- [x] 7. Document the layer
  - The feature guide bullet, the requirements section naming SCRUM-499, and the section list in the
    local documentation rule with the rendered rule files.
  - _Requirements: 5.1_
  - _Files: docs/features.md, docs/product-requirements.md, .rules/local/documentation.md_

- [x] 8. Verify the gates
  - `ruff check . && ruff format --check .`, `pytest --cov`, `python scripts/rules.py check`, and
    `cd frontend && npm run lint && npm run typecheck && npm run test:coverage`.
  - _Requirements: 5.2_
