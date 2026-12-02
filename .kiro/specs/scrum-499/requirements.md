# SCRUM-499 — NOAA GOES infrared cloud overlay

## Introduction

The SCRUM-498 spike recommended NOAA nowCOAST's GeoServer as the one free, keyless, public-domain
satellite source for the map. This ticket adds its GOES longwave infrared composite as an opt-in
overlay, so the map can show where the clouds are as well as the forecast wind, with no backend
route, no API key, no new dependency and no content-security-policy change.

## Requirement 1 — An opt-in layer that remembers itself

**User story:** as a boater planning a passage, I want to see the satellite cloud cover over the
chart, so that I can tell an overcast day from a clear one before I leave.

1.1 WHEN the app opens in a browser that has never turned the layer on THEN the system shall start
with the satellite cloud layer off.
1.2 WHEN the user switches *Show satellite clouds (GOES infrared)* on THEN the system shall store
`map_satellite_clouds_visible = 'true'` and draw the layer.
1.3 WHEN the app is reloaded with that value stored THEN the system shall draw the layer again.
1.4 WHEN the stored value is anything other than `'true'` THEN the system shall treat the layer as
off.

## Requirement 2 — The WMS layer and where it stacks

2.1 WHEN the layer is on THEN the system shall request
`https://nowcoast.noaa.gov/geoserver/ows` with `layers=satellite:goes_longwave_imagery`,
`format=image/png`, `transparent=true`, `version=1.3.0`, CRS EPSG:3857 and the attribution
"NOAA nowCOAST".
2.2 WHEN the layer is on THEN the system shall draw it over every base map, in a pane above the
base tiles and the charts and below the depth shading, the seamarks and the wind layers.
2.3 WHEN the user turns the layer off THEN the system shall remove the layer and leave every other
layer mounted.

## Requirement 3 — Attribution and export

3.1 WHEN the layer is on THEN the system shall show the NOAA nowCOAST credit in the map's
attribution line.
3.2 WHEN an image is exported while the layer is on THEN the export shall stay available, include
the overlay and credit NOAA nowCOAST in the footer.
3.3 WHEN the layer is off THEN the export footer shall not carry that credit, and no export mode
shall be restricted in any case, because the imagery is public domain.

## Requirement 4 — Failure stays quiet and usable

4.1 WHEN a cloud tile fails to load THEN the system shall log one clear console error naming the
NOAA GOES layer.
4.2 WHEN further tiles fail after that THEN the system shall not repeat the message for the same
mount.
4.3 WHEN the request fails THEN the map, its base map and the wind layers shall stay usable.

## Requirement 5 — Documentation and gates

5.1 WHEN the layer ships THEN `docs/features.md` and `docs/product-requirements.md` shall describe
it, the requirements section shall be named in `.rules/local/documentation.md`, and the ticket
shall be named in the requirements record.
5.2 WHEN the change is complete THEN the backend and frontend gates shall pass with coverage at or
above the current thresholds.
