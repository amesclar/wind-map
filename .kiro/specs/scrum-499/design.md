# SCRUM-499 — Design

## Overview

One opt-in Leaflet WMS overlay, mounted by the base-layer hook beside the seamarks and the CHS
NONNA shading, with a Map Settings row, a stored toggle, an export credit and no backend change.

## Glossary

- **nowCOAST** — NOAA's free, keyless GeoServer of operational nowcasts and satellite imagery.
- **GOES longwave imagery** — `satellite:goes_longwave_imagery`, the GOES-East and GOES-West
  composite of Band 14 (11.2 µm), refreshed every five minutes, public domain.
- **Cloud pane** — the Leaflet pane the overlay draws in, so its order against the other layers is
  fixed however the toggles are flipped.
- **Overlay** — a layer drawn over a base map, not a value of `MapTileLayer`, so it never appears in
  the base-map radios.

## Architecture

The layer is another entry in the overlay module, mounted by `useBaseLayers` in its own effect:

- `components/mapOverlays.ts` — `CLOUD_URL`, `CLOUD_LAYERS`, `CLOUD_ATTRIBUTION_TEXT`,
  `CLOUD_PANE`, `CLOUD_OPACITY` and `cloudLayerConfig()`, the WMS 1.3.0 request with
  `crs: L.CRS.EPSG3857` (1.3.0 sends `CRS=`, and the service's 4326 default would swap the axes).
- `components/mapTiles.ts` — re-exports those names, so every caller keeps importing one module.
- `hooks/useSettings.ts` + `constants.ts` — `cloudsVisible` / `setCloudsVisible` on
  `map_satellite_clouds_visible`, off and parsed strictly like every other layer toggle.
- `hooks/useBaseLayers.ts` — one effect that creates `cloudPane` at z-index 207 with
  `pointer-events: none`, mounts the WMS layer, logs one error on `tileerror`, and removes the layer
  on toggle off.
- `components/mapSettingsSchema.tsx` — the "Satellite Clouds" section and its row; the dialog and
  `AppDialogs` only pass the state through.
- `hooks/useMapExport.ts` + `utils/mapExport.ts` — the `clouds` footer credit while the layer is on.
- `App.tsx`, `components/MapView.tsx` — the prop wiring.

The request is the one the spike measured: `GetMap` over the Salish Sea answers 200 `image/png`
with `access-control-allow-origin: *`, so no proxy, no canvas tainting and no CSP edit. The answer
is opaque greyscale at every pixel, so the layer is faded at 0.6 over the dark bases and multiplied
at 0.8 over the light ones, where a fade moves the map too little to see; the capture repeats both
so an export matches the screen.

## Correctness properties

- **P1** (1.1, 1.3, 1.4) — the stored value is the only source of the layer's state, and anything
  but `'true'` is off.
- **P2** (2.1) — the request carries exactly the URL, layer name, format, version, CRS and
  attribution the ticket names.
- **P3** (2.2, 2.3) — z 207 is above the charts (205, 206) and below the shading (208), the aids
  (210) and the wind layers (250, 600); turning it off removes only this layer.
- **P4** (3.1, 3.2, 3.3) — the Leaflet attribution line always carries the credit while mounted, the
  export footer carries it only while the layer is on, and no export mode is disabled.
- **P5** (4.1, 4.2, 4.3) — the first failed tile logs one line per mount and the rest of the map is
  untouched.
- **P6** (5.1, 5.2) — the docs name the ticket and the gates stay at or above their thresholds.

## Files and functions to change

| File | Change |
| --- | --- |
| `frontend/src/components/mapOverlays.ts` | `cloudLayerConfig()` and its constants |
| `frontend/src/components/mapTiles.ts` | re-export the cloud names |
| `frontend/src/constants.ts` | `STORAGE_KEYS.clouds` |
| `frontend/src/hooks/useSettings.ts` | `parseClouds`, state and setters |
| `frontend/src/hooks/useBaseLayers.ts` | `cloudsVisible` option and the mounting effect |
| `frontend/src/components/mapSettingsSchema.tsx` | the Satellite Clouds section |
| `frontend/src/components/MapSettingsModal.tsx`, `AppDialogs.tsx` | pass the state |
| `frontend/src/components/MapView.tsx`, `App.tsx` | prop wiring |
| `frontend/src/hooks/useMapExport.ts`, `utils/mapExport.ts` | the export credit |
| `frontend/src/components/mapTiles.test.ts`, `MapView.bases.test.tsx`, `MapSettingsModal.layers.test.tsx`, `hooks/useSettings.test.ts`, `utils/mapExport.test.ts` | tests |
| `docs/features.md`, `docs/product-requirements.md`, `.rules/local/documentation.md` | documentation |
