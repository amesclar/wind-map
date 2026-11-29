/**
 * The three chart bases (SCRUM-370): the NOAA paper chart, its Canadian CHS counterpart and the
 * Open Waters Seamap style. Each block is one remote service - URL, layers, credit, notice, clip
 * bounds and pane - and the layer constructor the mount code calls. The base-map table in
 * `mapTiles.ts` re-exports all of it, so importers still name one module.
 */

import L from 'leaflet';

/**
 * One layer from the table. `kind` lets the mount code tell a WMS from an XYZ template and from the
 * vector style, which MapLibre renders instead of Leaflet.
 */
export type TileLayerConfig =
  | { kind: 'xyz'; url: string; options: L.TileLayerOptions }
  | { kind: 'wms'; url: string; options: L.WMSOptions }
  | { kind: 'vector'; url: string; attribution: string; maxZoom: number };

/*
 * NOAA Chart Display (SCRUM-203). The only candidate that rendered a real paper chart, and it is
 * fully opaque: measured 0 % transparent pixels, and `TRANSPARENT=true` returns a byte-identical
 * image to `false`. It therefore replaces the base map instead of overlaying one.
 */
const NOAA_CHART_URL =
  'https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer';
/**
 * Chart information, features, soundings, obstructions and aids to navigation. SCRUM-202 measured
 * every layer alone: 8 (data-quality polygons) is 28.1 KB of a 112 KB tile and unwanted, and
 * 4, 5, 7 and 9-12 were blank at the control views.
 */
export const NOAA_CHART_LAYERS = '0,1,2,3,6';
export const NOAA_ATTRIBUTION =
  '&copy; <a href="https://nauticalcharts.noaa.gov/">NOAA Office of Coast Survey</a>';
/** Plain-text credit for the export footer and the settings note. */
export const NOAA_ATTRIBUTION_TEXT = '© NOAA Office of Coast Survey';
export const NOAA_NOTICE = 'Not for navigation';
export const NOAA_COVERAGE_NOTICE =
  'NOAA chart coverage stops at the Canadian border. North of it, and below zoom 12, the normal base map shows instead. Not for navigation.';
/** Never `.osm-dark-tiles`: the chart is a light map and the dark filter would invert it. */
export const CHART_TILE_CLASS = 'noaa-chart-tiles';
/**
 * The chart is clipped at this latitude and this zoom (SCRUM-203, from SCRUM-200). Outside its
 * coverage the service answers with one uniform cream tile - 0 % ink at z10, z12 and z14 over the
 * Strait of Georgia - which as a layer hides the base map instead of leaving a hole.
 */
export const CHART_COVERAGE_MAX_LAT = 49.6;
export const CHART_MIN_ZOOM = 12;
/** Above the base tiles (200) and below the seamarks (210). */
export const CHART_PANE = 'chartPane';

/**
 * What the tile-failure chip says (SCRUM-217). The substrate is still there, so the message names
 * what is actually on screen rather than claiming the map is broken.
 */
export const CHART_TILE_FAILURE_NOTICE =
  "Chart tiles unavailable — the base map is showing instead. NOAA's service may be busy or down.";
/** One stray tile from panning is normal; a run of them means the service is failing. */
export const CHART_TILE_FAILURE_THRESHOLD = 3;
export const CHART_TILE_FAILURE_WINDOW_MS = 10_000;

/** Coverage box the chart layer is clipped to; shared by the mount and its tests. */
export const CHART_BOUNDS = { south: -85, west: -180, north: CHART_COVERAGE_MAX_LAT, east: -60 };

/**
 * CHS ENC chart (SCRUM-342): the Canadian counterpart to the NOAA paper chart.
 *
 * DFO publishes its ENC compilation as WMS under the Open Government Licence - Canada, updated
 * weekly, so B.C. waters - which the NOAA chart stops short of at 49.6 N - get real chart ink for
 * the first time. Measured 2026-11-28: Victoria, Nanaimo, Vancouver and Johnstone Strait all return
 * chart tiles (143-227 KB), the response is a transparent PNG, and it carries CORS headers, so the
 * canvas export can read it. Only EPSG:4326 answers: EPSG:3857 returns a blank tile.
 */
export const CHS_CHART_URL =
  'https://egisp.dfo-mpo.gc.ca/arcgis/rest/services/chs/ENC_MaritimeChartService/MapServer/exts/MaritimeChartService/WMSServer';
/** Chart information, features, soundings, obstructions and aids: every layer the service offers. */
export const CHS_CHART_LAYERS = '0,1,2,3,4,5,6,7,8,9,10,11,12';
export const CHS_ATTRIBUTION =
  '&copy; <a href="https://www.chs-shc.ca/">CHS</a> — contains information licensed under the <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence – Canada</a>';
/** Plain-text credit for the export footer and the settings note (licence condition). */
export const CHS_ATTRIBUTION_TEXT = '© CHS — Open Government Licence – Canada';
export const CHS_NOTICE = 'Not for navigation';
export const CHS_COVERAGE_NOTICE =
  'CHS coverage follows Canadian waters: where it ends, the base map shows instead. Not for navigation.';
/**
 * The service answers outside its extent with a blank tile near the border and with a non-PNG error
 * further away, so requests are clipped to Canadian Pacific waters rather than left to the service.
 */
export const CHS_BOUNDS = { south: 47.9, west: -141, north: 56, east: -122 };
export const CHS_TILE_CLASS = 'chs-chart-tiles';

/**
 * Open Waters: Seamap as a base style (SCRUM-206). Kept as an option rather than the chart
 * substitute (SCRUM-200): vector navigation aids and depth shading, no soundings, and tiles that
 * stop at z14. MapLibre overzooms them past that, which keeps vector labels crisp where a raster
 * base would blur, so the layer is not cut in at the tile ceiling.
 */
export const SEAMAP_STYLE_URL = 'https://tiles.openwaters.io/seamap/style.json';
export const SEAMAP_ATTRIBUTION_TEXT = '© Open Waters: Seamap · © OpenStreetMap contributors';
export const SEAMAP_NOTICE = 'Not for navigation';
export const SEAMAP_MAX_NATIVE_ZOOM = 14;
/** The chart pane: above the base tiles (200), below the depth shading (208) and aids (210). */
export const SEAMAP_PANE = CHART_PANE;

/**
 * The clip at 49.6 N is a data limit, not a rendering fault, so the edge is drawn as a chart-ink
 * dashed rule in its own pane: above the chart (205) and below the depth shading (208). SCRUM-215.
 */
export const CHART_EDGE_PANE = 'chartEdgePane';
/** Names the limit where the rule crosses the viewport, so the cut explains itself without a hover. */
export const CHART_EDGE_NOTICE =
  'NOAA chart coverage ends at 49.6° N. Canadian waters north of it show the base map.';

/** WMS request for the paper chart, clipped by the caller to `CHART_BOUNDS`. */
export function chartLayerConfig(): TileLayerConfig {
  return {
    kind: 'wms',
    url: NOAA_CHART_URL,
    options: {
      layers: NOAA_CHART_LAYERS,
      format: 'image/png',
      version: '1.1.1',
      // The service defaults to 4326, whose lat,lon axis order returns blank tiles (SCRUM-202).
      crs: L.CRS.EPSG3857,
      attribution: NOAA_ATTRIBUTION,
      className: CHART_TILE_CLASS,
      maxZoom: 19,
      crossOrigin: true,
      // No `transparent: true`: the service ignores it, and the tiles carry no alpha to give back.
    },
  };
}

/** WMS request for the CHS chart, clipped by the caller to `CHS_BOUNDS`. */
export function chsChartLayerConfig(): TileLayerConfig {
  return {
    kind: 'wms',
    url: CHS_CHART_URL,
    options: {
      layers: CHS_CHART_LAYERS,
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      // The service wants the BBOX in lat,lon order. Leaflet swaps the axes only for this exact CRS
      // object (`this._crs === EPSG4326` in TileLayer.WMS), so the singleton must not be copied.
      crs: L.CRS.EPSG4326,
      attribution: CHS_ATTRIBUTION,
      className: CHS_TILE_CLASS,
      maxZoom: 19,
      crossOrigin: true,
    },
  };
}

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** The vector style for the fifth base radio; the URL goes to MapLibre, not a Leaflet tile layer. */
export function seamapLayerConfig(): TileLayerConfig {
  return {
    kind: 'vector',
    url: SEAMAP_STYLE_URL,
    attribution: `&copy; <a href="https://openwaters.io/">Open Waters: Seamap</a> &middot; ${OSM_ATTRIBUTION}`,
    maxZoom: SEAMAP_MAX_NATIVE_ZOOM,
  };
}
