/**
 * The two overlays that are not base maps (SCRUM-370): OpenSeaMap seamarks (SCRUM-175) and the CHS
 * NONNA depth shading (SCRUM-205). Both draw over a base, so neither appears in `MapTileLayer` or the
 * base-map radios. `mapTiles.ts` re-exports everything here.
 */

import L from 'leaflet';
import type { MapTileLayer } from '../types';
import type { TileLayerConfig } from './mapChartSources';

/**
 * The seamark overlay's own pane (SCRUM-175): above the base tiles (200), below the wind colour
 * gradient (250), so the gradient and barbs always read on top of the nautical detail.
 */
export const SEAMARK_PANE = 'seamarkPane';
const SEAMARK_ATTRIBUTION = 'Seamarks &copy; <a href="https://www.openseamap.org">OpenSeaMap</a> contributors';
/** Plain-text seamark credit for the exported footer and the settings toggle (licence condition). */
export const SEAMARK_ATTRIBUTION_TEXT = 'Seamarks © OpenSeaMap contributors';
/** OpenSeaMap data is not surveyed for navigation; the toggle and the export both say so. */
export const SEAMARK_NOTICE = 'Not for navigation';

/** Both paper charts: the NOAA one and its Canadian counterpart (SCRUM-342). */
const isChartBase = (layer: MapTileLayer): boolean => layer === 'paper_chart' || layer === 'chs_chart';

/**
 * The paper chart draws NOAA's own aids to navigation, so the OpenSeaMap overlay would put a second,
 * possibly disagreeing set of buoys and lights on top of it (SCRUM-214). The stored toggle is never
 * changed: the overlay comes back as soon as another base map is chosen.
 */
export function seamarksShownFor(layer: MapTileLayer, seamarksVisible: boolean): boolean {
  return seamarksVisible && !isChartBase(layer);
}

/** Why the seamark toggle is inert on the chart; shown in Map Settings and nowhere else. */
export const SEAMARK_HIDDEN_ON_CHART =
  "Hidden on the paper charts, which already draw the hydrographic office's aids to navigation. Your seamark setting applies on the other base maps.";

/**
 * URL and options for the OpenSeaMap seamark overlay (SCRUM-175). It is an overlay, so it stays
 * out of `MapTileLayer` and the base-map radios. Measured 2026-11-25: z12 to z19 all answer 200
 * with `access-control-allow-origin: *`, so `maxZoom` matches the base layers and `crossOrigin`
 * keeps the tiles usable in the canvas export. Nearly empty tiles are normal outside Europe.
 */
export function seamarkLayerConfig(): Extract<TileLayerConfig, { kind: 'xyz' }> {
  return {
    kind: 'xyz',
    url: 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',
    options: {
      attribution: SEAMARK_ATTRIBUTION,
      pane: SEAMARK_PANE,
      maxZoom: 19,
      crossOrigin: true,
    },
  };
}

/**
 * CHS NONNA bathymetry (SCRUM-205): depth context for B.C. waters, where the NOAA chart has no
 * coverage. Unlike the chart it is a true overlay - measured 23-81 % clear pixels per tile - so it
 * draws over a base map instead of replacing one, and at 0.7 the base map, labels and contours all
 * stay legible. It is a bathymetric overview: shaded depth and contours, no soundings and no aids.
 */
export const NONNA_URL = 'https://nonna-geoserver.data.chs-shc.ca/geoserver/wms';
/** `NONNA 10` is the 10 m product; `NONNA 100` carries nothing at chart zooms that this one lacks. */
export const NONNA_LAYERS = 'nonna:NONNA 10';
const NONNA_ATTRIBUTION = 'Bathymetry &copy; <a href="https://data.chs-shc.ca/">CHS NONNA</a>';
/** Plain-text credit for the exported footer and the settings toggle (licence condition). */
export const NONNA_ATTRIBUTION_TEXT = 'Bathymetry © CHS NONNA';
/** NONNA is explicitly non-navigational; the toggle and the export both say so. */
export const NONNA_NOTICE = 'Not for navigation';
/**
 * The CHS clickwrap requires a derivative notice wherever its data appears in another product, and
 * that the inclusion must not read as an endorsement by CHS or DFO. The full wording is in
 * `docs/product-requirements.md`; this is the sentence the toggle carries.
 */
export const NONNA_DERIVATIVE_NOTICE =
  'This product has been produced by Wind Map and includes data provided by the Canadian Hydrographic Service of the Department of Fisheries and Oceans. The incorporation of that data does NOT constitute an endorsement by CHS or DFO of this product.';
/**
 * Between the chart (205) and the seamarks (210) in its own pane, not the seamark pane: the depth
 * shading then stays under the aids whatever order the two overlays are toggled in.
 */
export const NONNA_PANE = 'nonnaPane';
/** Measured in SCRUM-200: contours stay legible and the dark base map still reads through. */
export const NONNA_OPACITY = 0.7;
/** Below z8 the layer carries nothing useful, so it is not requested at all. */
export const NONNA_MIN_ZOOM = 8;
/** NONNA 10 is published to z12; above that the z12 tiles upscale instead of coming back blank. */
export const NONNA_MAX_NATIVE_ZOOM = 12;

/**
 * NOAA GOES infrared clouds (SCRUM-499): the opt-in weather overlay the SCRUM-498 spike recommended.
 * nowCOAST is keyless and its imagery is public domain, so there is no banner, notice or export
 * restriction to carry. Measured 2026-12-02: a GetMap over the Salish Sea answers 200 `image/png`
 * with `access-control-allow-origin: *` and `cache-control: max-age=600`, so no proxy is needed and
 * the canvas export can capture the tiles.
 */
export const CLOUD_URL = 'https://nowcoast.noaa.gov/geoserver/ows';
/** GOES-East and GOES-West longwave infrared (Band 14, 11.2 µm), a composite refreshed every 5 min. */
export const CLOUD_LAYERS = 'satellite:goes_longwave_imagery';
const CLOUD_ATTRIBUTION = '&copy; <a href="https://nowcoast.noaa.gov/">NOAA nowCOAST</a>';
/** Plain-text credit for the exported footer and the settings row (attribution is requested). */
export const CLOUD_ATTRIBUTION_TEXT = 'Satellite clouds © NOAA nowCOAST';
/**
 * Above the base tiles (200) and the charts (205) and below the depth shading (208), the aids (210)
 * and the wind layers (250), so the clouds hide no navigation detail and no wind field.
 */
export const CLOUD_PANE = 'cloudPane';
/**
 * Every GetMap answer is opaque greyscale - measured 2026-12-02: no transparent pixel at all, and
 * luminance 150-210 - so it needs a treatment, not full strength. Over a dark base the grey sheet
 * is a visible veil at 0.6 (a real CARTO z10 tile, mean luminance 48, becomes 132 and keeps 40 % of
 * its contrast). Over a light base the same sheet is invisible: composited at 0.45 on the z12 paper
 * chart (mean 211) the image does not change (199 against 211) and no cloud reads, while at 0.9 the
 * chart is washed out. Light bases therefore get `multiply` (`CLOUD_MULTIPLY_CLASS`), where a
 * light-grey cloud darkens the map and leaves its ink legible.
 */
export const CLOUD_OPACITY_ON_DARK = 0.6;
export const CLOUD_OPACITY_ON_LIGHT = 0.8;
/**
 * The class that makes a light base shade rather than fade: the imagery is a light-grey sheet, so
 * multiplying it dims the map by 60-80 % of the cloud's value and the cloud field reads as shading,
 * while every label, sounding and contour keeps its contrast. The capture repeats it in canvas.
 */
export const CLOUD_MULTIPLY_CLASS = 'cloud-tiles-multiply';
/**
 * The clouds never request a time dimension: nowCOAST serves the latest composite by default.
 * `lightBase` picks the treatment: a plain fade over the dark bases, `multiply` over the charts,
 * OSM Light and any future light sheet, where a fade cannot be seen at all.
 */
export function cloudLayerConfig(lightBase = false): TileLayerConfig {
  return {
    kind: 'wms',
    url: CLOUD_URL,
    options: {
      layers: CLOUD_LAYERS,
      format: 'image/png',
      transparent: true,
      // 1.3.0 sends `CRS=`; without EPSG:3857 the service's 4326 default puts lat before lon.
      version: '1.3.0',
      crs: L.CRS.EPSG3857,
      attribution: CLOUD_ATTRIBUTION,
      pane: CLOUD_PANE,
      opacity: lightBase ? CLOUD_OPACITY_ON_LIGHT : CLOUD_OPACITY_ON_DARK,
      ...(lightBase ? { className: CLOUD_MULTIPLY_CLASS } : {}),
      crossOrigin: true,
      maxZoom: 19,
    },
  };
}

/** WMS request for the CHS NONNA overlay, drawn at `NONNA_OPACITY` in its own pane. */
export function nonnaLayerConfig(): TileLayerConfig {
  return {
    kind: 'wms',
    url: NONNA_URL,
    options: {
      layers: NONNA_LAYERS,
      format: 'image/png',
      transparent: true,
      // NONNA runs 1.3.0, where EPSG:3857 goes in `CRS=`; NOAA's 1.1.1 chart wants `SRS=`.
      version: '1.3.0',
      crs: L.CRS.EPSG3857,
      attribution: NONNA_ATTRIBUTION,
      pane: NONNA_PANE,
      opacity: NONNA_OPACITY,
      crossOrigin: true,
      minZoom: NONNA_MIN_ZOOM,
      maxNativeZoom: NONNA_MAX_NATIVE_ZOOM,
      maxZoom: 19,
    },
  };
}
