/**
 * Base map tile layers (SCRUM-92: one table instead of three if/else branches).
 *
 * SCRUM-370 moved the remote services out: the three charts now live in `mapChartSources.ts`, the
 * seamark and NONNA overlays in `mapOverlays.ts`, and the Google session in `mapGoogle.ts`. This
 * file keeps what describes the choice itself - the layer table, the OpenStreetMap bases, their
 * export restriction and the failure notice - and re-exports the moved names, so every caller
 * still imports from here.
 */
import type { MapTileLayer } from '../types';
import {
  type TileLayerConfig,
  CHS_ATTRIBUTION_TEXT,
  CHS_COVERAGE_NOTICE,
  CHS_NOTICE,
  NOAA_ATTRIBUTION_TEXT,
  NOAA_COVERAGE_NOTICE,
  NOAA_NOTICE,
  SEAMAP_ATTRIBUTION_TEXT,
  SEAMAP_NOTICE,
  chartLayerConfig,
  chsChartLayerConfig,
  seamapLayerConfig,
} from './mapChartSources';
import { GOOGLE_SATELLITE_ATTRIBUTION, GOOGLE_SATELLITE_ATTRIBUTION_TEXT } from './mapGoogle';

export type { TileLayerConfig };
export {
  CHART_BOUNDS,
  CHART_COVERAGE_MAX_LAT,
  CHART_EDGE_NOTICE,
  CHART_EDGE_PANE,
  CHART_MIN_ZOOM,
  CHART_PANE,
  CHART_TILE_CLASS,
  CHART_TILE_FAILURE_NOTICE,
  CHART_TILE_FAILURE_THRESHOLD,
  CHART_TILE_FAILURE_WINDOW_MS,
  CHS_ATTRIBUTION,
  CHS_ATTRIBUTION_TEXT,
  CHS_BOUNDS,
  CHS_CHART_LAYERS,
  CHS_CHART_URL,
  CHS_COVERAGE_NOTICE,
  CHS_NOTICE,
  CHS_TILE_CLASS,
  NOAA_ATTRIBUTION,
  NOAA_ATTRIBUTION_TEXT,
  NOAA_CHART_LAYERS,
  NOAA_COVERAGE_NOTICE,
  NOAA_NOTICE,
  SEAMAP_ATTRIBUTION_TEXT,
  SEAMAP_MAX_NATIVE_ZOOM,
  SEAMAP_NOTICE,
  SEAMAP_PANE,
  SEAMAP_STYLE_URL,
  chartLayerConfig,
  chsChartLayerConfig,
  seamapLayerConfig,
} from './mapChartSources';
export {
  CLOUD_ATTRIBUTION_TEXT,
  CLOUD_LAYERS,
  CLOUD_MULTIPLY_CLASS,
  CLOUD_OPACITY_ON_DARK,
  CLOUD_OPACITY_ON_LIGHT,
  CLOUD_PANE,
  CLOUD_URL,
  cloudLayerConfig,
  NONNA_ATTRIBUTION_TEXT,
  NONNA_DERIVATIVE_NOTICE,
  NONNA_LAYERS,
  NONNA_MAX_NATIVE_ZOOM,
  NONNA_MIN_ZOOM,
  NONNA_NOTICE,
  NONNA_OPACITY,
  NONNA_PANE,
  NONNA_URL,
  SEAMARK_ATTRIBUTION_TEXT,
  SEAMARK_HIDDEN_ON_CHART,
  SEAMARK_NOTICE,
  SEAMARK_PANE,
  nonnaLayerConfig,
  seamarkLayerConfig,
  seamarksShownFor,
} from './mapOverlays';
export {
  GOOGLE_MAP_EXPORT_DISABLED_REASON,
  GOOGLE_MAP_EXPORT_DISABLED_TOOLTIP,
  GOOGLE_SATELLITE_ATTRIBUTION,
  GOOGLE_SATELLITE_ATTRIBUTION_TEXT,
  type GoogleSessionData,
  fetchGoogleSession,
  resetGoogleSessionCache,
} from './mapGoogle';

/**
 * Light bases (SCRUM-221): the Map Settings modal follows the tone of the selected base. Seamap
 * draws over the dark substrate, so it stays dark.
 */
const LIGHT_TILE_LAYERS: ReadonlySet<MapTileLayer> = new Set<MapTileLayer>([
  'paper_chart',
  'chs_chart',
  'osm_standard',
]);

export const isLightTileLayer = (layer: MapTileLayer): boolean => LIGHT_TILE_LAYERS.has(layer);

/**
 * Short names shown in the base-map radios and on the navbar button (SCRUM-322, SCRUM-326).
 * One table so the button cannot drift from the chosen layer's label.
 */
export const TILE_LAYER_NAMES: Record<MapTileLayer, string> = {
  carto_dark: 'CARTO',
  osm_dark: 'OSM Dark',
  osm_standard: 'OSM Light',
  paper_chart: 'NOAA',
  chs_chart: 'CHS',
  seamap: 'OpenWater',
  google_satellite: 'Google Satellite',
  esri_satellite: 'Esri Satellite',
};

export const tileLayerName = (layer: MapTileLayer): string => TILE_LAYER_NAMES[layer];

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const CARTO_ATTRIBUTION = `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`;

/**
 * Esri World Imagery (SCRUM-497): the imagery base that may be exported. SCRUM-307 recommended it
 * over Google precisely because capturing its tiles is allowed, and arcgisonline answers
 * `Access-Control-Allow-Origin: *` (measured 2026-12-02), so the canvas capture is not tainted and
 * both export modes stay open. Its template orders y before x, unlike CARTO and OSM.
 */
export const ESRI_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const ESRI_MAX_ZOOM = 19;
export const ESRI_ATTRIBUTION =
  'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community';
export const ESRI_ATTRIBUTION_TEXT =
  'Tiles © Esri — Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community';

/**
 * The Foundation's own tiles (SCRUM-333, restored after SCRUM-301 removed them). Their terms permit
 * "normal interactive viewing by a human ... only the tiles needed for the current viewport" and
 * forbid pre-emptive fetching, which is exactly what a range export does: it moves the map and
 * captures frames nobody is looking at. So the bases are an opt-in, never the default, and the
 * range export is refused on them - the copy is the owner's (2026-11-27).
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION_TEXT = '© OpenStreetMap contributors';
export const OSM_RANGE_EXPORT_NOTE = 'Time-lapsed exports not supported';
export const OSM_RANGE_EXPORT_REASON =
  'Time-lapsed exports not supported on the OpenStreetMap base maps: their terms permit current-view viewing only. Switch to CARTO, NOAA or Seamap to export a range.';

/** The two OpenStreetMap bases, which carry the range-export restriction. */
export const isOsmLayer = (layer: MapTileLayer): boolean =>
  layer === 'osm_dark' || layer === 'osm_standard';

/** Why the range mode is unavailable on this base, or undefined when it is available. */
export const osmRangeExportBlockedReason = (layer: MapTileLayer): string | undefined =>
  isOsmLayer(layer) ? OSM_RANGE_EXPORT_REASON : undefined;

/**
 * The same per-batch rule for the base map (SCRUM-302). A provider that blocks or breaks shows an
 * empty map, which reads as a rendering bug, so the notice names the base and offers a retry.
 */
export const BASE_TILE_FAILURE_THRESHOLD = 3;
export const BASE_TILE_FAILURE_WINDOW_MS = 10_000;

/** "The CARTO base map is not loading — try another base map." */
export const baseTileFailureNotice = (layer: MapTileLayer): string =>
  `The ${tileLayerName(layer)} base map is not loading — try another base map.`;

/**
 * Bases drawn on a light sheet. They get the darker temperature ramp and the darker barb ring, and
 * the gradient is attenuated so their own symbols stay readable (SCRUM-203, SCRUM-206).
 */
export function isLightBase(layer: MapTileLayer): boolean {
  return layer === 'paper_chart' || layer === 'chs_chart' || layer === 'seamap' || layer === 'osm_standard';
}

/** Both paper charts: the NOAA one and its Canadian counterpart (SCRUM-342). */
export function isChartBase(layer: MapTileLayer): boolean {
  return layer === 'paper_chart' || layer === 'chs_chart';
}

/** Why the selected chart has no data here, in that chart's own terms. */
export function chartCoverageNotice(layer: MapTileLayer): string {
  return layer === 'chs_chart' ? CHS_COVERAGE_NOTICE : NOAA_COVERAGE_NOTICE;
}

/** Plain-text attribution for the exported image (SCRUM-116); every provider requires it. */
export function attributionText(layer: MapTileLayer): string {
  if (layer === 'paper_chart') return `${NOAA_ATTRIBUTION_TEXT} · ${NOAA_NOTICE}`;
  if (layer === 'chs_chart') return `${CHS_ATTRIBUTION_TEXT} · ${CHS_NOTICE}`;
  if (layer === 'seamap') return `${SEAMAP_ATTRIBUTION_TEXT} · ${SEAMAP_NOTICE}`;
  if (layer === 'google_satellite') return GOOGLE_SATELLITE_ATTRIBUTION_TEXT;
  if (layer === 'esri_satellite') return ESRI_ATTRIBUTION_TEXT;
  if (isOsmLayer(layer)) return OSM_ATTRIBUTION_TEXT;
  // CARTO's credit is ODbL on its data, so both names are required (SCRUM-301).
  return '© OpenStreetMap contributors © CARTO';
}

/**
 * URL and options for a tile layer. CARTO uses the key-authenticated URL when a key is set; without
 * one it builds the unkeyed URL, which CARTO answers with its `API KEY REQUIRED` tile (SCRUM-301).
 * The overloads keep the shape for a known layer, so callers do not have to re-narrow the union.
 */
export function tileLayerConfig(
  layer: 'paper_chart' | 'chs_chart',
  cartoApiKey?: string,
): Extract<TileLayerConfig, { kind: 'wms' }>;
export function tileLayerConfig(
  layer: 'seamap',
  cartoApiKey?: string,
): Extract<TileLayerConfig, { kind: 'vector' }>;
export function tileLayerConfig(
  layer: 'carto_dark' | 'osm_dark' | 'osm_standard' | 'google_satellite' | 'esri_satellite',
  cartoApiKey?: string,
  googleTileUrl?: string,
): Extract<TileLayerConfig, { kind: 'xyz' }>;
export function tileLayerConfig(
  layer: MapTileLayer,
  cartoApiKey?: string,
  googleTileUrl?: string,
): TileLayerConfig;
export function tileLayerConfig(
  layer: MapTileLayer,
  cartoApiKey = '',
  googleTileUrl = '',
): TileLayerConfig {
  switch (layer) {
    case 'carto_dark': {
      const key = cartoApiKey.trim();
      return {
        kind: 'xyz',
        url: key
          ? `https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`
          : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        options: { attribution: CARTO_ATTRIBUTION, subdomains: 'abcd', maxZoom: 19, crossOrigin: true },
      };
    }
    case 'osm_standard':
      return {
        kind: 'xyz',
        url: OSM_TILE_URL,
        options: { attribution: OSM_ATTRIBUTION, maxZoom: 19, crossOrigin: true },
      };
    case 'osm_dark':
      return {
        kind: 'xyz',
        url: OSM_TILE_URL,
        // SCRUM-301 kept this filter and its export handling precisely so the light tiles could
        // come back dark without a second provider.
        options: {
          attribution: OSM_ATTRIBUTION,
          maxZoom: 19,
          crossOrigin: true,
          className: 'osm-dark-tiles',
        },
      };
    case 'paper_chart':
      return chartLayerConfig() as Extract<TileLayerConfig, { kind: 'wms' }>;
    case 'chs_chart':
      return chsChartLayerConfig() as Extract<TileLayerConfig, { kind: 'wms' }>;
    case 'seamap':
      return seamapLayerConfig() as Extract<TileLayerConfig, { kind: 'vector' }>;
    case 'google_satellite':
      return {
        kind: 'xyz',
        url: googleTileUrl || '',
        options: { attribution: GOOGLE_SATELLITE_ATTRIBUTION, maxZoom: 21, crossOrigin: true },
      };
    case 'esri_satellite':
      return {
        kind: 'xyz',
        url: ESRI_TILE_URL,
        options: { attribution: ESRI_ATTRIBUTION, maxZoom: ESRI_MAX_ZOOM, crossOrigin: true },
      };
  }
}

/**
 * Standard-resolution tiles for a metered or slow link (SCRUM-520): the `{r}` placeholder asks
 * CARTO for the retina sheet, four times the pixels, and a phone on Save-Data or 2G cannot use
 * them. Only an xyz layer has the placeholder, so every other config is returned unchanged.
 */
export function withoutRetina(config: TileLayerConfig): TileLayerConfig {
  if (config.kind !== 'xyz' || !config.url.includes('{r}')) return config;
  return { ...config, url: config.url.replace('{r}', '') };
}
