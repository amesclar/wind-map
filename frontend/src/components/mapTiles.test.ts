import { describe, expect, it } from 'vitest';
import L from 'leaflet';
import { http, HttpResponse, server } from '../test/msw/server';
import {
  attributionText,
  chartCoverageNotice,
  CHS_ATTRIBUTION_TEXT,
  CHS_BOUNDS,
  CHS_CHART_LAYERS,
  CHS_CHART_URL,
  CHS_COVERAGE_NOTICE,
  CHS_NOTICE,
  CHS_TILE_CLASS,
  CLOUD_ATTRIBUTION_TEXT,
  CLOUD_LAYERS,
  CLOUD_MULTIPLY_CLASS,
  CLOUD_OPACITY_ON_DARK,
  CLOUD_OPACITY_ON_LIGHT,
  CLOUD_PANE,
  CLOUD_URL,
  cloudLayerConfig,
  ESRI_ATTRIBUTION_TEXT,
  ESRI_MAX_ZOOM,
  ESRI_TILE_URL,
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
  fetchGoogleSession,
  resetGoogleSessionCache,
  GOOGLE_MAP_EXPORT_DISABLED_REASON,
  GOOGLE_MAP_EXPORT_DISABLED_TOOLTIP,
  GOOGLE_SATELLITE_ATTRIBUTION,
  GOOGLE_SATELLITE_ATTRIBUTION_TEXT,
  NOAA_ATTRIBUTION_TEXT,
  NOAA_NOTICE,
  NONNA_ATTRIBUTION_TEXT,
  NONNA_DERIVATIVE_NOTICE,
  NONNA_LAYERS,
  NONNA_MAX_NATIVE_ZOOM,
  NONNA_MIN_ZOOM,
  NONNA_NOTICE,
  NONNA_OPACITY,
  NONNA_PANE,
  nonnaLayerConfig,
  isChartBase,
  isLightBase,
  isLightTileLayer,
  osmRangeExportBlockedReason,
  SEAMAP_ATTRIBUTION_TEXT,
  SEAMAP_MAX_NATIVE_ZOOM,
  SEAMAP_NOTICE,
  SEAMAP_PANE,
  SEAMAP_STYLE_URL,
  seamapLayerConfig,
  SEAMARK_ATTRIBUTION_TEXT,
  SEAMARK_NOTICE,
  SEAMARK_PANE,
  seamarkLayerConfig,
  seamarksShownFor,
  SEAMARK_HIDDEN_ON_CHART,
  tileLayerConfig,
  TILE_LAYER_NAMES,
  tileLayerName,
} from './mapTiles';
import { gridDimensions, MAX_GRID_DIM } from '../hooks/useWindGrid';

describe('seamapLayerConfig (SCRUM-206)', () => {
  it('hands MapLibre the vector style and records the z14 tile ceiling', () => {
    const config = tileLayerConfig('seamap');
    expect(config.kind).toBe('vector');
    expect(config.url).toBe(SEAMAP_STYLE_URL);
    expect(SEAMAP_STYLE_URL).toBe('https://tiles.openwaters.io/seamap/style.json');
    expect(SEAMAP_MAX_NATIVE_ZOOM).toBe(14);
    expect(config).toEqual(seamapLayerConfig());
    // Above the base tiles (200), below the depth shading (208) and the seamarks (210).
    expect(SEAMAP_PANE).toBe(CHART_PANE);
  });

  it('credits both licences and repeats the navigation notice in the settings and the footer', () => {
    expect(SEAMAP_ATTRIBUTION_TEXT).toBe('© Open Waters: Seamap · © OpenStreetMap contributors');
    expect(SEAMAP_NOTICE).toBe('Not for navigation');
    expect(attributionText('seamap')).toBe(`${SEAMAP_ATTRIBUTION_TEXT} · ${SEAMAP_NOTICE}`);
    const config = seamapLayerConfig();
    expect(config.kind === 'vector' && config.attribution).toContain('OpenStreetMap');
  });

  it('leaves the remaining attribution strings untouched', () => {
    expect(attributionText('paper_chart')).toBe('© NOAA Office of Coast Survey · Not for navigation');
    expect(attributionText('carto_dark')).toBe('© OpenStreetMap contributors © CARTO');
  });
});

describe('TILE_LAYER_NAMES (SCRUM-322, SCRUM-326)', () => {
  it('names every base map once and resolves each id to its short label', () => {
    expect(TILE_LAYER_NAMES).toEqual({
      carto_dark: 'CARTO',
      osm_dark: 'OSM Dark',
      osm_standard: 'OSM Light',
      paper_chart: 'NOAA',
      chs_chart: 'CHS',
      seamap: 'OpenWater',
      google_satellite: 'Google Satellite',
      esri_satellite: 'Esri Satellite',
    });
    for (const layer of Object.keys(TILE_LAYER_NAMES) as (keyof typeof TILE_LAYER_NAMES)[]) {
      expect(tileLayerName(layer)).toBe(TILE_LAYER_NAMES[layer]);
    }
  });
});

describe('isLightBase (SCRUM-206)', () => {
  it('marks both light sheets, and no dark base', () => {
    expect(isLightBase('paper_chart')).toBe(true);
    expect(isLightBase('chs_chart')).toBe(true);
    expect(isLightBase('seamap')).toBe(true);
    for (const layer of ['carto_dark', 'google_satellite', 'esri_satellite'] as const) {
      expect(isLightBase(layer)).toBe(false);
    }
  });
});

describe('Esri World Imagery base (SCRUM-497)', () => {
  it("asks arcgisonline for the {z}/{y}/{x} imagery tiles and caps at zoom 19", () => {
    const config = tileLayerConfig('esri_satellite');
    if (config.kind !== 'xyz') throw new Error('the Esri base must be an xyz layer');

    expect(config.url).toBe(ESRI_TILE_URL);
    // CodeQL reads a substring host test as incomplete URL sanitisation (SCRUM-497), so parse it.
    expect(new URL(config.url).hostname).toBe('server.arcgisonline.com');
    // Esri's template orders y before x, unlike CARTO's and OpenStreetMap's.
    expect(config.url.endsWith('/tile/{z}/{y}/{x}')).toBe(true);
    expect(config.options.maxZoom).toBe(ESRI_MAX_ZOOM);
    expect(ESRI_MAX_ZOOM).toBe(19);
    // The export draws these tiles into a canvas, which needs CORS (measured `*` on 2026-12-02).
    expect(config.options.crossOrigin).toBe(true);
    expect(config.options.attribution).toContain('Esri');
  });

  it('credits Esri in the settings row and in the export footer', () => {
    expect(TILE_LAYER_NAMES.esri_satellite).toBe('Esri Satellite');
    expect(attributionText('esri_satellite')).toBe(ESRI_ATTRIBUTION_TEXT);
    expect(attributionText('esri_satellite')).toContain('Tiles © Esri');
  });

  it('stays dark and exportable, unlike the OpenStreetMap bases', () => {
    expect(isLightBase('esri_satellite')).toBe(false);
    expect(isLightTileLayer('esri_satellite')).toBe(false);
    // Both export modes stay open: no range-export restriction is registered for this base.
    expect(osmRangeExportBlockedReason('esri_satellite')).toBeUndefined();
  });
});

describe('tileLayerConfig (SCRUM-92)', () => {
  it('uses the keyed CARTO URL only when a key is set', () => {
    expect(tileLayerConfig('carto_dark', '').url).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
    expect(tileLayerConfig('carto_dark', ' a b ').url).toContain('/rastertiles/dark_all/{z}/{x}/{y}.png?key=a%20b');
    expect(tileLayerConfig('carto_dark').options.attribution).toContain('CARTO');
  });

  it('never asks the OpenStreetMap volunteer servers for a base tile (SCRUM-301)', () => {
    for (const layer of ['carto_dark', 'paper_chart', 'seamap', 'google_satellite'] as const) {
      expect(tileLayerConfig(layer).url).not.toContain('tile.openstreetmap.org');
    }
  });
});

describe('seamarkLayerConfig (SCRUM-175)', () => {
  it('draws OpenSeaMap tiles in their own pane, above the base map and below the wind layers', () => {
    const { url, options } = seamarkLayerConfig();
    expect(url).toBe('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png');
    expect(options.pane).toBe(SEAMARK_PANE);
    expect(options.crossOrigin).toBe(true);
    // Measured 2026-11-25: z12 to z19 all answer 200, so the overlay follows the base layers.
    expect(options.maxZoom).toBe(19);
    expect(options.attribution).toContain('OpenSeaMap');
  });

  it('carries the licence credit and the navigation notice for the toggle and the export', () => {
    expect(SEAMARK_ATTRIBUTION_TEXT).toBe('Seamarks © OpenSeaMap contributors');
    expect(SEAMARK_NOTICE).toBe('Not for navigation');
  });
});

describe('seamarksShownFor (SCRUM-214)', () => {
  it('hides the overlay on the paper chart and keeps it on every other base', () => {
    expect(seamarksShownFor('paper_chart', true)).toBe(false);
    for (const layer of ['carto_dark', 'seamap', 'google_satellite'] as const) {
      expect(seamarksShownFor(layer, true)).toBe(true);
    }
    // The stored toggle still decides for every base; it is only overridden on the chart.
    expect(seamarksShownFor('carto_dark', false)).toBe(false);
  });

  it('explains why the toggle does nothing on the chart', () => {
    expect(SEAMARK_HIDDEN_ON_CHART).toContain('aids to navigation');
    expect(SEAMARK_HIDDEN_ON_CHART).toContain('other base maps');
  });
});

describe('nonnaLayerConfig (SCRUM-205)', () => {
  const nonna = () => {
    const config = nonnaLayerConfig();
    if (config.kind !== 'wms') throw new Error('NONNA must be a WMS layer');
    return config;
  };

  it('asks for NONNA 10 as WMS 1.3.0 in EPSG:3857, transparent and cross-origin', () => {
    const { url, options } = nonna();
    expect(url).toBe('https://nonna-geoserver.data.chs-shc.ca/geoserver/wms');
    expect(options.layers).toBe(NONNA_LAYERS);
    expect(options.format).toBe('image/png');
    expect(options.transparent).toBe(true);
    // NONNA runs 1.3.0 and takes `CRS=`; the NOAA chart's 1.1.1 takes `SRS=` (SCRUM-202).
    expect(options.version).toBe('1.3.0');
    expect(options.crs).toBe(L.CRS.EPSG3857);
    expect(options.crossOrigin).toBe(true);
    expect(options.opacity).toBe(NONNA_OPACITY);
  });

  it('stacks between the chart and the seamarks and caps at its native zoom', () => {
    const { options } = nonna();
    expect(options.pane).toBe(NONNA_PANE);
    // A separate pane from the seamarks, so toggle order cannot bury the aids under the depth.
    expect(NONNA_PANE).not.toBe(SEAMARK_PANE);
    expect(options.minZoom).toBe(NONNA_MIN_ZOOM);
    expect(options.maxNativeZoom).toBe(NONNA_MAX_NATIVE_ZOOM);
    expect(options.maxZoom).toBe(19);
    expect(NONNA_MAX_NATIVE_ZOOM).toBeLessThan(19);
  });

  it('carries the CHS credit, the navigation notice and the derivative notice', () => {
    expect(NONNA_ATTRIBUTION_TEXT).toBe('Bathymetry © CHS NONNA');
    expect(NONNA_NOTICE).toBe('Not for navigation');
    expect(NONNA_DERIVATIVE_NOTICE).toContain('Canadian Hydrographic Service');
    expect(NONNA_DERIVATIVE_NOTICE).toContain('does NOT constitute an endorsement');
  });
});

describe('cloudLayerConfig (SCRUM-499)', () => {
  const clouds = (lightBase = false) => {
    const config = cloudLayerConfig(lightBase);
    if (config.kind !== 'wms') throw new Error('the GOES clouds must be a WMS layer');
    return config;
  };

  it('asks nowCOAST for the GOES longwave composite as WMS 1.3.0 in EPSG:3857', () => {
    const { url, options } = clouds();
    expect(url).toBe('https://nowcoast.noaa.gov/geoserver/ows');
    expect(url).toBe(CLOUD_URL);
    expect(options.layers).toBe('satellite:goes_longwave_imagery');
    expect(options.layers).toBe(CLOUD_LAYERS);
    expect(options.format).toBe('image/png');
    expect(options.transparent).toBe(true);
    // 1.3.0 sends `CRS=`; without EPSG:3857 the service's 4326 default puts lat before lon.
    expect(options.version).toBe('1.3.0');
    expect(options.crs).toBe(L.CRS.EPSG3857);
    expect(options.crossOrigin).toBe(true);
    expect(options.maxZoom).toBe(19);
  });

  it('stacks above the charts and under the depth shading, the aids and the wind layers', () => {
    const { options } = clouds();
    expect(options.pane).toBe(CLOUD_PANE);
    expect(CLOUD_PANE).not.toBe(NONNA_PANE);
    expect(CLOUD_PANE).not.toBe(SEAMARK_PANE);
  });

  it('fades over the dark bases and shades the light ones, where a fade is invisible (SCRUM-499)', () => {
    const dark = clouds();
    expect(dark.options.opacity).toBe(CLOUD_OPACITY_ON_DARK);
    expect(dark.options.className).toBeUndefined();

    const light = clouds(true);
    expect(light.options.opacity).toBe(CLOUD_OPACITY_ON_LIGHT);
    expect(light.options.className).toBe(CLOUD_MULTIPLY_CLASS);
    expect(CLOUD_MULTIPLY_CLASS).toBe('cloud-tiles-multiply');
    // Measured: 0.45 over the paper chart changed its mean luminance from 211 to 199 with no cloud
    // visible, so a light base gets a multiply instead of a stronger fade that would wash the ink.
    expect(CLOUD_OPACITY_ON_LIGHT).toBeGreaterThan(CLOUD_OPACITY_ON_DARK);
  });

  it('credits NOAA nowCOAST for the settings row and the export footer', () => {
    expect(CLOUD_ATTRIBUTION_TEXT).toBe('Satellite clouds © NOAA nowCOAST');
  });
});

describe('paper chart tile config (SCRUM-203)', () => {
  it('asks for the NOAA chart as WMS 1.1.1 in EPSG:3857, never through the dark filter', () => {
    const chart = tileLayerConfig('paper_chart');
    if (chart.kind !== 'wms') throw new Error('the paper chart must be a WMS layer');

    expect(chart.kind).toBe('wms');
    expect(chart.url).toContain('NOAAChartDisplay');
    expect(chart.options.layers).toBe('0,1,2,3,6');
    expect(chart.options.format).toBe('image/png');
    expect(chart.options.version).toBe('1.1.1');
    // Default 4326 returns blank tiles: the service wants the Web Mercator CRS (SCRUM-202).
    expect(chart.options.crs).toBe(L.CRS.EPSG3857);
    expect(chart.options.crossOrigin).toBe(true);
    expect(chart.options.maxZoom).toBe(19);
    expect(chart.options.className).toBe(CHART_TILE_CLASS);
    expect(chart.options.className).not.toContain('osm-dark-tiles');
  });

  it('counts a batch of failures, not one stray tile, as an outage (SCRUM-217)', () => {
    expect(CHART_TILE_FAILURE_THRESHOLD).toBeGreaterThan(1);
    expect(CHART_TILE_FAILURE_WINDOW_MS).toBeGreaterThan(0);
    expect(CHART_TILE_FAILURE_NOTICE).toContain('base map');
  });

  it('exports the clip and zoom floor the mount and the notice share', () => {
    expect(CHART_COVERAGE_MAX_LAT).toBe(49.6);
    expect(CHART_MIN_ZOOM).toBe(12);
    expect(CHART_PANE).toBe('chartPane');
    expect(CHART_BOUNDS.north).toBe(CHART_COVERAGE_MAX_LAT);
  });

  it('names the edge treatment and its limit (SCRUM-215)', () => {
    expect(CHART_EDGE_PANE).toBe('chartEdgePane');
    expect(CHART_EDGE_NOTICE).toContain('49.6');
    expect(CHART_EDGE_NOTICE).toContain('base map');
  });

  it('credits NOAA with the navigation notice and leaves the other strings unchanged', () => {
    expect(attributionText('paper_chart')).toBe(`${NOAA_ATTRIBUTION_TEXT} · ${NOAA_NOTICE}`);
    expect(attributionText('carto_dark')).toBe('© OpenStreetMap contributors © CARTO');
    expect(attributionText('google_satellite')).toBe(GOOGLE_SATELLITE_ATTRIBUTION_TEXT);
  });

  it('configures google_satellite as xyz raster layer with attribution (SCRUM-311)', () => {
    const config = tileLayerConfig('google_satellite', '', 'https://tile.googleapis.com/test/{z}/{x}/{y}');
    expect(config.kind).toBe('xyz');
    if (config.kind === 'xyz') {
      expect(config.url).toBe('https://tile.googleapis.com/test/{z}/{x}/{y}');
      expect(config.options.maxZoom).toBe(21);
      expect(config.options.crossOrigin).toBe(true);
      expect(config.options.attribution).toBe(GOOGLE_SATELLITE_ATTRIBUTION);
    }
  });

  it('provides export disabled tooltip and reason strings for Google Maps', () => {
    expect(GOOGLE_MAP_EXPORT_DISABLED_TOOLTIP).toContain('Export is disabled on Google Maps');
    expect(GOOGLE_MAP_EXPORT_DISABLED_REASON).toContain('licensing restrictions');
  });

  it('fetches the Google session once and fetches again after a reset (SCRUM-311)', async () => {
    const calls: string[] = [];
    const record = ({ request }: { request: Request }) => {
      if (request.url.includes('/api/map/google-session')) calls.push(request.url);
    };
    server.events.on('request:start', record);
    resetGoogleSessionCache();

    try {
      const first = await fetchGoogleSession();
      const second = await fetchGoogleSession();
      expect(first.session).toBe('session-token');
      expect(second).toBe(first);
      expect(calls).toHaveLength(1);

      resetGoogleSessionCache();
      await fetchGoogleSession();
      expect(calls).toHaveLength(2);
    } finally {
      server.events.removeListener('request:start', record);
      resetGoogleSessionCache();
    }
  });

  it('does not cache a failed Google session request (SCRUM-311)', async () => {
    server.use(http.get('*/api/map/google-session', () => HttpResponse.json({}, { status: 503 })));
    resetGoogleSessionCache();

    try {
      await expect(fetchGoogleSession()).rejects.toThrow('Google session failed: 503');
      await expect(fetchGoogleSession()).rejects.toThrow('Google session failed: 503');
    } finally {
      resetGoogleSessionCache();
    }
  });

  it('never puts the CSS dark filter on a base layer (SCRUM-301)', () => {
    for (const layer of ['carto_dark', 'paper_chart', 'google_satellite'] as const) {
      const config = tileLayerConfig(layer) as { options?: { className?: string } };
      expect(config.options?.className ?? '').not.toContain('osm-dark-tiles');
    }
    // Seamap is a vector style, so a CSS tile filter cannot reach it at all.
    expect(seamapLayerConfig().kind).toBe('vector');
  });
});

describe('CHS chart tile config (SCRUM-342)', () => {
  it('asks for the CHS ENC service as WMS 1.3.0 in EPSG:4326', () => {
    const chart = tileLayerConfig('chs_chart');
    if (chart.kind !== 'wms') throw new Error('the CHS chart must be a WMS layer');

    expect(chart.url).toBe(CHS_CHART_URL);
    expect(chart.url).toContain('ENC_MaritimeChartService');
    expect(chart.options.layers).toBe(CHS_CHART_LAYERS);
    expect(chart.options.format).toBe('image/png');
    expect(chart.options.transparent).toBe(true);
    expect(chart.options.version).toBe('1.3.0');
    // Leaflet orders the BBOX lat,lon only for this exact CRS object, and the service needs it:
    // the same box in lon,lat order came back blank in the 2026-11-28 probes.
    expect(chart.options.crs).toBe(L.CRS.EPSG4326);
    expect(chart.options.crossOrigin).toBe(true);
    expect(chart.options.className).toBe(CHS_TILE_CLASS);
  });

  it('clips to Canadian Pacific waters, south of the NOAA clip so B.C. is covered', () => {
    expect(CHS_BOUNDS.south).toBe(47.9);
    expect(CHS_BOUNDS.north).toBe(56);
    expect(CHS_BOUNDS.west).toBe(-141);
    expect(CHS_BOUNDS.east).toBe(-122);
    expect(CHS_BOUNDS.south).toBeLessThan(CHART_COVERAGE_MAX_LAT);
  });

  it('carries the Open Government Licence credit and the navigation notice', () => {
    expect(CHS_ATTRIBUTION_TEXT).toContain('Open Government Licence');
    expect(attributionText('chs_chart')).toBe(`${CHS_ATTRIBUTION_TEXT} · ${CHS_NOTICE}`);
    expect(CHS_COVERAGE_NOTICE).toContain('Not for navigation');
    expect(chartCoverageNotice('chs_chart')).toBe(CHS_COVERAGE_NOTICE);
    expect(chartCoverageNotice('paper_chart')).toContain('Canadian border');
    const chart = tileLayerConfig('chs_chart');
    expect(chart.kind === 'wms' && chart.options.attribution).toContain('Open Government Licence');
  });

  it('treats both charts alike: light sheet, chart base, seamarks suppressed', () => {
    expect(isChartBase('paper_chart')).toBe(true);
    expect(isChartBase('chs_chart')).toBe(true);
    expect(isChartBase('seamap')).toBe(false);
    expect(seamarksShownFor('chs_chart', true)).toBe(false);
    expect(seamarksShownFor('carto_dark', true)).toBe(true);
  });
});

describe('gridDimensions', () => {
  it('targets one barb per 80px, between 2 and 20 per axis', () => {
    expect(gridDimensions({ x: 800, y: 600 })).toEqual({ cols: 10, rows: 8 });
    expect(gridDimensions({ x: 50, y: 50 })).toEqual({ cols: 2, rows: 2 });
    expect(gridDimensions({ x: 5000, y: 5000 })).toEqual({ cols: 20, rows: 20 });
  });

  it('caps a full view inside the Open-Meteo per-minute budget (SCRUM-194)', () => {
    // One call per point against 600 per minute, so a full view must stay well below it.
    expect(MAX_GRID_DIM * MAX_GRID_DIM).toBeLessThanOrEqual(600);
  });
});
