import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapView } from './MapView';
import { WIND_COLOR_OPACITY_ON_CHART, WIND_COLOR_PANE } from './WindColorOverlay';
import { makeLocation } from '../test/fixtures';
import leaflet, {
  createdMarkers,
  createdTileLayers,
  currentMap,
  markerAt,
  resetLeafletMock,
} from '../test/leafletMock';
import { CHART_MIN_ZOOM, CHART_PANE, CLOUD_PANE, ESRI_TILE_URL, NONNA_PANE } from './mapTiles';
import * as api from '../api/client';

vi.mock('leaflet', () => import('../test/leafletMock'));

// The Seamap style loads MapLibre on demand (SCRUM-206); its own module is covered by
// seamapLayer.test, so here only the mount, the pane and the cleanup matter.
const seamap = vi.hoisted(() => ({
  createSeamapLayer: vi.fn(),
  mountSeamapLayer: vi.fn(),
}));
vi.mock('./seamapLayer', () => seamap);

// The shared wind grid fetch lives in MapView (SCRUM-122).
vi.mock('../api/client', () => ({
  fetchWindGrid: vi.fn(),
  fetchPointTide: vi.fn(),
  parseQuotaExhausted: vi.fn(),
}));

beforeEach(() => {
  resetLeafletMock();
  vi.mocked(api.fetchWindGrid).mockReset();
  vi.mocked(api.fetchPointTide).mockReset();
});

const baseProps = {
  selectedLocation: null,
  onSelectLocation: () => {},
  weatherMap: {},
  tileLayerType: 'carto_dark' as const,
  cartoApiKey: '',
  selectedModel: 'best_match',
  windOverlayVisible: false,
  windColorOverlayVisible: false,
  selectedGridPoint: null,
  onGridPointSelect: () => {},
};

describe('MapView startup focus (SCRUM-248)', () => {
  const focus = makeLocation({
    id: 7,
    name: 'My Current Location',
    latitude: 48.1,
    longitude: -122.4,
  });

  it('flies to the focus without selecting the marker or opening its pop-up', () => {
    render(<MapView {...baseProps} locations={[focus]} focusLocation={focus} />);

    const marker = markerAt(focus.latitude, focus.longitude)!;
    expect(currentMap().flyTo).toHaveBeenCalledWith([focus.latitude, focus.longitude], 13, expect.any(Object));
    expect(marker.openPopup).not.toHaveBeenCalled();
    expect((marker.icon as { html?: string }).html ?? '').not.toContain('scale-110');
  });

  it('flies to a selected location and opens its pop-up', () => {
    const location = makeLocation();
    render(<MapView {...baseProps} locations={[location]} selectedLocation={location} />);

    const marker = markerAt(location.latitude, location.longitude)!;
    expect(currentMap().flyTo).toHaveBeenCalledWith([location.latitude, location.longitude], 13, expect.any(Object));
    expect(marker.openPopup).toHaveBeenCalledTimes(1);
    expect((marker.icon as { html?: string }).html ?? '').toContain('scale-110');
  });
});

describe('MapView zoom control (SCRUM-319)', () => {
  it('shows the live zoom level and keeps the +/- steps in it', () => {
    render(<MapView {...baseProps} locations={[]} />);
    expect(screen.getByTestId('zoom-level').textContent).toBe('13');

    fireEvent.click(screen.getByLabelText('Zoom in'));
    expect(currentMap().zoomIn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('zoom-level').textContent).toBe('14');

    fireEvent.click(screen.getByLabelText('Zoom out'));
    fireEvent.click(screen.getByLabelText('Zoom out'));
    expect(currentMap().zoomOut).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('zoom-level').textContent).toBe('12');
  });

  it('follows a zoom made without the buttons', () => {
    render(<MapView {...baseProps} locations={[]} />);

    act(() => {
      currentMap().zoom = 6;
      currentMap().fire('zoomend');
    });

    expect(screen.getByTestId('zoom-level').textContent).toBe('6');
  });

  it('keeps the user zoom when a location is selected', () => {
    const location = makeLocation();
    const { rerender } = render(<MapView {...baseProps} locations={[location]} />);
    const map = currentMap();
    map.zoom = 15;

    rerender(<MapView {...baseProps} locations={[location]} selectedLocation={location} />);

    expect(map.flyTo).toHaveBeenCalledWith([location.latitude, location.longitude], 15, expect.any(Object));
  });

  it('raises a selection to the chart floor and no further', () => {
    const first = makeLocation({ id: 1 });
    const second = makeLocation({ id: 2 });
    const props = {
      ...baseProps,
      locations: [first, second],
      tileLayerType: 'paper_chart' as const,
    };
    const { rerender } = render(<MapView {...props} />);
    const map = currentMap();
    map.zoom = CHART_MIN_ZOOM - 2;

    rerender(<MapView {...props} selectedLocation={second} />);

    expect(map.flyTo).toHaveBeenCalledWith([second.latitude, second.longitude], CHART_MIN_ZOOM, expect.any(Object));
  });
});

describe('MapView B.C. depth overlay (SCRUM-205)', () => {
  const nonnaCalls = () =>
    leaflet.tileLayer.wms.mock.calls.filter(
      ([, options]) => (options as { pane?: string } | undefined)?.pane === NONNA_PANE,
    );

  it('adds NONNA in its own pane between the chart and the seamarks, and removes it', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(<MapView {...baseProps} locations={[]} bcDepthVisible />);

    await waitFor(() => expect(nonnaCalls()).toHaveLength(1));
    expect(nonnaCalls()[0][0]).toContain('nonna-geoserver.data.chs-shc.ca');
    const pane = currentMap().panes[NONNA_PANE];
    expect(pane.style.zIndex).toBe('208');
    expect(pane.style.pointerEvents).toBe('none');

    const layer = leaflet.tileLayer.wms.mock.results[leaflet.tileLayer.wms.mock.calls.indexOf(nonnaCalls()[0])]
      .value as { remove: ReturnType<typeof vi.fn> };

    rerender(<MapView {...baseProps} locations={[]} bcDepthVisible={false} />);
    await waitFor(() => expect(layer.remove).toHaveBeenCalled());
  });

  it('leaves the seamark layer alone when the depth overlay toggles', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(<MapView {...baseProps} locations={[]} seamarksVisible />);
    const seamark = createdTileLayers.find((layer) => layer.options?.pane === 'seamarkPane')!;

    rerender(<MapView {...baseProps} locations={[]} seamarksVisible bcDepthVisible />);
    await waitFor(() => expect(nonnaCalls()).toHaveLength(1));
    expect(seamark.remove).not.toHaveBeenCalled();

    rerender(<MapView {...baseProps} locations={[]} seamarksVisible bcDepthVisible={false} />);
    await waitFor(() => expect(nonnaCalls()).toHaveLength(1));
    expect(seamark.remove).not.toHaveBeenCalled();
  });

  it('adds no depth layer when it is off', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(<MapView {...baseProps} locations={[]} />);

    await new Promise((r) => setTimeout(r, 0));
    expect(nonnaCalls()).toHaveLength(0);
  });
});

describe('MapView satellite clouds overlay (SCRUM-499)', () => {
  const cloudCalls = () =>
    leaflet.tileLayer.wms.mock.calls.filter(
      ([, options]) => (options as { pane?: string } | undefined)?.pane === CLOUD_PANE,
    );

  it('draws the GOES WMS in its own pane above the chart and below the aids, and removes it', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(<MapView {...baseProps} locations={[]} cloudsVisible />);

    await waitFor(() => expect(cloudCalls()).toHaveLength(1));
    expect(cloudCalls()[0][0]).toBe('https://nowcoast.noaa.gov/geoserver/ows');
    expect((cloudCalls()[0][1] as { layers?: string }).layers).toBe('satellite:goes_longwave_imagery');

    const pane = currentMap().panes[CLOUD_PANE];
    expect(pane.style.zIndex).toBe('207');
    expect(pane.style.pointerEvents).toBe('none');

    const layer = leaflet.tileLayer.wms.mock.results[leaflet.tileLayer.wms.mock.calls.indexOf(cloudCalls()[0])]
      .value as { remove: ReturnType<typeof vi.fn> };

    rerender(<MapView {...baseProps} locations={[]} cloudsVisible={false} />);
    await waitFor(() => expect(layer.remove).toHaveBeenCalled());
  });

  it('shades a light base instead of fading it, and switches when the base changes (SCRUM-499)', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const { rerender } = render(
      <MapView {...baseProps} locations={[]} tileLayerType="paper_chart" cloudsVisible />,
    );

    await waitFor(() => expect(cloudCalls()).toHaveLength(1));
    const light = cloudCalls()[0][1] as { className?: string; opacity?: number };
    expect(light.className).toBe('cloud-tiles-multiply');
    expect(light.opacity).toBe(0.8);

    rerender(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" cloudsVisible />);
    await waitFor(() => expect(cloudCalls()).toHaveLength(2));
    const dark = cloudCalls()[1][1] as { className?: string; opacity?: number };
    expect(dark.className).toBeUndefined();
    expect(dark.opacity).toBe(0.6);
  });

  it('adds no cloud layer when it is off', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    render(<MapView {...baseProps} locations={[]} />);

    await new Promise((r) => setTimeout(r, 0));
    expect(cloudCalls()).toHaveLength(0);
  });

  it('logs one clear error on a failed tile and leaves the map usable', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<MapView {...baseProps} locations={[]} cloudsVisible />);
      await waitFor(() => expect(cloudCalls()).toHaveLength(1));

      const layer = createdTileLayers.find((created) => created.options?.pane === CLOUD_PANE)!;
      layer.fire('tileerror');
      layer.fire('tileerror');

      const cloudErrors = error.mock.calls.filter((call) => String(call[0]).includes('NOAA GOES'));
      expect(cloudErrors).toHaveLength(1);
      expect(String(cloudErrors[0][0])).toContain('could not be loaded');
      // The map and its base layer are untouched, so a broken service is not a broken app.
      expect(screen.getByTestId('map-canvas')).toBeTruthy();
    } finally {
      error.mockRestore();
    }
  });
});

describe('MapView Seamap base (SCRUM-206)', () => {
  let glLayer: {
    addTo: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    getMaplibreMap: () => { loaded: () => boolean };
  };
  let unregister: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    glLayer = {
      addTo: vi.fn(),
      remove: vi.fn(),
      getMaplibreMap: () => ({ loaded: () => true }),
    };
    glLayer.addTo.mockReturnValue(glLayer);
    unregister = vi.fn();
    seamap.createSeamapLayer.mockReset();
    seamap.mountSeamapLayer.mockReset();
    seamap.createSeamapLayer.mockResolvedValue(glLayer);
    seamap.mountSeamapLayer.mockImplementation((map: unknown, layer: { addTo: (target: unknown) => unknown }) => {
      layer.addTo(map);
      return unregister;
    });
    vi.mocked(api.fetchWindGrid).mockResolvedValue([]);
  });

  it('mounts the CARTO substrate and one GL layer in the chart pane, then removes both', async () => {
    const { rerender } = render(<MapView {...baseProps} locations={[]} tileLayerType="seamap" />);

    await waitFor(() => expect(seamap.mountSeamapLayer).toHaveBeenCalledTimes(1));
    const substrate = createdTileLayers.find((layer) => layer.kind === 'xyz')!;
    expect(substrate.url).toContain('basemaps.cartocdn.com');
    expect(substrate.url).not.toContain('tile.openstreetmap.org');
    // The same pane as the chart: above the base tiles, below the depth shading and the aids.
    expect(currentMap().panes[CHART_PANE].style.zIndex).toBe('205');

    rerender(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);

    await waitFor(() => expect(glLayer.remove).toHaveBeenCalled());
    expect(unregister).toHaveBeenCalled();
    expect(substrate.remove).toHaveBeenCalled();
    // No GL layer is left behind and the plain base took its place.
    expect(
      createdTileLayers.filter((layer) => layer.options?.subdomains === 'abcd' && layer.remove.mock.calls.length === 0),
    ).toHaveLength(1);
  });

  it('removes the GL layer when the map goes away', async () => {
    const { unmount } = render(<MapView {...baseProps} locations={[]} tileLayerType="seamap" />);
    await waitFor(() => expect(seamap.mountSeamapLayer).toHaveBeenCalled());

    unmount();

    expect(unregister).toHaveBeenCalled();
    expect(glLayer.remove).toHaveBeenCalled();
  });

  it('never mounts the layer on a map that went away while the renderer loaded', async () => {
    let finish!: (layer: typeof glLayer) => void;
    seamap.createSeamapLayer.mockReturnValue(
      new Promise<typeof glLayer>((resolve) => {
        finish = resolve;
      }),
    );
    const { unmount } = render(<MapView {...baseProps} locations={[]} tileLayerType="seamap" />);
    await waitFor(() => expect(seamap.createSeamapLayer).toHaveBeenCalled());

    unmount();
    finish(glLayer);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(glLayer.addTo).not.toHaveBeenCalled();
    expect(seamap.mountSeamapLayer).not.toHaveBeenCalled();
  });

  it('gives the barbs the light-base ring and the gradient the attenuated wash', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
    ]);
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);

    render(
      <MapView
        {...baseProps}
        locations={[]}
        tileLayerType="seamap"
        windOverlayVisible
        windColorOverlayVisible
        selectedGridPoint={{ latitude: 48, longitude: -122 }}
      />,
    );

    await waitFor(() => expect(createdMarkers).toHaveLength(1));
    const html = (createdMarkers[0].icon as { html: string }).html;
    expect(html).toContain('data-barb-outline="true"');
    expect(html).toContain('box-shadow:0 0 0 2px #161b22');

    const canvas = currentMap().panes[WIND_COLOR_PANE].querySelector('canvas') as HTMLCanvasElement;
    await waitFor(() => expect(canvas.style.opacity).toBe(String(WIND_COLOR_OPACITY_ON_CHART)));
    context.mockRestore();
  });

  it('draws every grid barb on Seamap: the chart declutter is chart-only', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48.5,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
      {
        latitude: 48,
        longitude: -121,
        wind_speed_knots: 20,
        wind_direction_deg: 90,
        temperature_f: 50,
      },
    ]);
    render(<MapView {...baseProps} locations={[]} tileLayerType="seamap" windOverlayVisible />);

    const barbs = () =>
      createdMarkers.filter((marker) => ((marker.icon as { html?: string }).html ?? '').includes('data-wind-barb'));
    await waitFor(() => expect(barbs()).toHaveLength(2));
  });
});

describe('MapView Esri base (SCRUM-497)', () => {
  it("mounts one imagery layer with Esri's {z}/{y}/{x} template and no Google badge", () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="esri_satellite" />);

    // Matched on the whole template, not a host substring, which CodeQL flags (SCRUM-497).
    const layer = createdTileLayers.find((candidate) => candidate.url === ESRI_TILE_URL)!;
    expect(layer.kind).toBe('xyz');
    expect(layer.url).toBe(ESRI_TILE_URL);
    expect(new URL(ESRI_TILE_URL).hostname).toBe('server.arcgisonline.com');
    expect(ESRI_TILE_URL.endsWith('/tile/{z}/{y}/{x}')).toBe(true);
    expect(layer.options?.crossOrigin).toBe(true);
    expect(layer.options?.attribution).toContain('Esri');
    // The badge is Google's requirement; Esri's credit sits in the Leaflet attribution line.
    expect(screen.queryByTestId('google-maps-badge')).toBeNull();
  });
});

describe('MapView container ref (SCRUM-283)', () => {
  it('keeps the ref callback stable across a re-render', () => {
    // A changing ref callback makes React detach and reattach the node on every render, and
    // MapView re-renders on every grid update — the export hook's containerRef went null each time.
    const assignments: (HTMLDivElement | null)[] = [];
    const containerRef = {
      get current() {
        return assignments[assignments.length - 1] ?? null;
      },
      set current(node: HTMLDivElement | null) {
        assignments.push(node);
      },
    };

    const { rerender } = render(<MapView {...baseProps} locations={[]} containerRef={containerRef} />);
    const afterMount = assignments.length;
    expect(afterMount).toBe(1);
    expect(assignments[0]).not.toBeNull();

    rerender(<MapView {...baseProps} locations={[]} containerRef={containerRef} />);
    rerender(<MapView {...baseProps} locations={[]} containerRef={containerRef} />);

    expect(assignments.length).toBe(afterMount);
  });

  it('renders the Google logo badge when google_satellite is selected (SCRUM-311)', () => {
    const { rerender } = render(<MapView {...baseProps} locations={[]} tileLayerType="google_satellite" />);
    const badge = screen.getByTestId('google-maps-badge');
    expect(badge.querySelector('img')?.getAttribute('alt')).toBe('Google');

    rerender(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);
    expect(screen.queryByTestId('google-maps-badge')).toBeNull();
  });
});

// SCRUM-302: a provider that refuses or breaks used to look like a rendering bug.

describe('base map failure notice (SCRUM-302)', () => {
  const baseLayerMock = () => {
    const layers = createdTileLayers.filter((layer) => layer.kind === 'xyz' && layer.options?.pane !== 'seamarkPane');
    return layers[layers.length - 1];
  };

  const failBatch = () => {
    act(() => {
      const base = baseLayerMock();
      base.fire('tileerror');
      base.fire('tileerror');
      base.fire('tileerror');
      // The load that follows an outage's failed tiles must not hide the notice again.
      base.fire('load');
    });
  };

  it('names the base map after a failed batch, with both actions', () => {
    const onOpenMapSettings = vi.fn();
    render(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" onOpenMapSettings={onOpenMapSettings} />);

    failBatch();

    const notice = screen.getByTestId('base-tile-error-notice');
    expect(notice.textContent).toContain('CARTO');
    expect(notice.textContent).toContain('not loading');

    fireEvent.click(screen.getByTestId('base-open-settings'));
    expect(onOpenMapSettings).toHaveBeenCalledTimes(1);
  });

  it('ignores a single stray tile', () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);

    act(() => {
      baseLayerMock().fire('tileerror');
      baseLayerMock().fire('load');
    });

    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();
  });

  it('clears on a clean batch and stays dismissed until the next failure', () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);

    failBatch();
    expect(screen.getByTestId('base-tile-error-notice')).toBeTruthy();

    // A recovered service clears it without the user doing anything.
    act(() => baseLayerMock().fire('load'));
    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();

    failBatch();
    fireEvent.click(screen.getByTestId('base-dismiss'));
    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();
  });

  it('rebuilds the base layer when Retry is clicked', () => {
    render(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);
    const before = createdTileLayers.length;
    failBatch();

    fireEvent.click(screen.getByTestId('base-retry'));

    expect(createdTileLayers.length).toBe(before + 1);
    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();
  });

  it('clears on a base change and leaves the chart notice alone', () => {
    const { rerender } = render(<MapView {...baseProps} locations={[]} tileLayerType="carto_dark" />);
    failBatch();
    expect(screen.getByTestId('base-tile-error-notice')).toBeTruthy();

    rerender(<MapView {...baseProps} locations={[]} tileLayerType="paper_chart" />);
    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();

    // The chart's own failures belong to its own notice (SCRUM-217), never the base one.
    const chart = createdTileLayers.find((layer) => layer.kind === 'wms' && layer.url?.includes('NOAAChartDisplay'))!;
    act(() => {
      chart.fire('tileerror');
      chart.fire('tileerror');
      chart.fire('tileerror');
      chart.fire('load');
    });
    expect(screen.getByTestId('chart-tile-error-notice')).toBeTruthy();
    expect(screen.queryByTestId('base-tile-error-notice')).toBeNull();
  });
});

describe('MapView on a metered or slow link (SCRUM-520)', () => {
  afterEach(() => {
    delete (navigator as { connection?: unknown }).connection;
  });

  it('asks for standard CARTO tiles when Save-Data is on', () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });

    render(<MapView {...baseProps} locations={[]} />);

    const base = createdTileLayers.find((layer) => layer.url?.includes('cartocdn'))!;
    expect(base.url).toBe('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png');
  });
});
