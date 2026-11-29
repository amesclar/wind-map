import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MapView } from './MapView';
import { buildCurrentPopup } from './WaterCurrentChevron';
import { makeForecast, makeLocation, makePoint } from '../test/fixtures';
import { createdMarkers, currentMap, markerAt, resetLeafletMock } from '../test/leafletMock';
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

describe('MapView popups (SCRUM-92)', () => {
  it('escapes location text so it cannot inject HTML', () => {
    const evil = makeLocation({
      id: 9,
      name: '<img src=x onerror="alert(1)">',
      admin1: '<b>bold</b>',
      country: 'A & B',
      is_default: false,
    });
    render(<MapView {...baseProps} locations={[evil]} />);

    expect(createdMarkers).toHaveLength(1);
    const html = createdMarkers[0].popupHtml!;
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;, A &amp; B');

    // Parsed as HTML, the name is plain text, not an element.
    const div = document.createElement('div');
    div.innerHTML = html;
    expect(div.querySelector('img')).toBeNull();
    expect(div.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it('binds the shared placement options and keeps an edge pop-up inside the panel (SCRUM-252)', () => {
    render(<MapView {...baseProps} locations={[makeLocation({ id: 3 })]} />);

    expect(createdMarkers[0].popupOptions).toMatchObject({
      autoPan: true,
      keepInView: true,
    });
    expect(createdMarkers[0].popupOptions?.autoPanPaddingTopLeft).toEqual([12, 88]);

    const popup = document.createElement('div');
    popup.className = 'leaflet-popup';
    const tip = document.createElement('div');
    tip.className = 'leaflet-popup-tip-container';
    popup.append(tip);
    document.body.append(popup);

    act(() => currentMap().fire('popupopen', { popup: { getElement: () => popup } }));

    // jsdom reports every rect as empty, so the card looks like it sits in the top-left corner.
    expect(popup.style.marginLeft).toBe('12px');
    expect(popup.style.marginTop).toBe('88px');
    expect(tip.style.display).toBe('none');

    popup.remove();
  });
});

describe('MapView popup tide block (SCRUM-316)', () => {
  const tide = {
    latitude: 48.19,
    longitude: -122.74,
    datum: 'msl',
    unit: 'm',
    hour: '2026-11-25T12:00',
    points: [{ time: '2026-11-25T12:00', height_m: 1.4 }],
    last_extreme: {
      type: 'low' as const,
      time: '2026-11-25T03:40',
      height_m: 0.2,
    },
    next_extreme: {
      type: 'high' as const,
      time: '2026-11-25T15:38',
      height_m: 2.3,
    },
    next_extreme_after: null,
  };

  /** A minimal pop-up element carrying the slot the builders write, opened on the map. */
  function openPopupWithSlot(latitude: number, longitude: number) {
    const popup = document.createElement('div');
    popup.className = 'leaflet-popup';
    popup.innerHTML = `<div data-tide-slot data-tide-lat="${latitude}" data-tide-lon="${longitude}"></div>`;
    document.body.append(popup);
    act(() => currentMap().fire('popupopen', { popup: { getElement: () => popup } }));
    return {
      popup,
      slot: popup.querySelector<HTMLElement>('[data-tide-slot]')!,
    };
  }

  it('fills the slot when the tide loads', async () => {
    vi.mocked(api.fetchPointTide).mockResolvedValueOnce(tide);
    render(<MapView {...baseProps} locations={[]} />);
    const { popup, slot } = openPopupWithSlot(48.19, -122.74);

    await waitFor(() => expect(slot.textContent).toContain('Tide · above MSL'));
    expect(api.fetchPointTide).toHaveBeenCalledWith(48.19, -122.74, null);
    popup.remove();
  });

  it('fills the tide inside a water-current pop-up (SCRUM-375)', async () => {
    vi.mocked(api.fetchPointTide).mockResolvedValueOnce(tide);
    render(<MapView {...baseProps} locations={[]} />);
    const popup = document.createElement('div');
    popup.className = 'leaflet-popup';
    popup.innerHTML = buildCurrentPopup(
      // A point the earlier tests have not cached, so this one really makes the request.
      { latitude: 48.31, longitude: -122.61, velocity_knots: 1.2, direction_deg: 90 },
      'knots',
      'Mon 23 Nov 12:00 PST',
    );
    document.body.append(popup);
    act(() => currentMap().fire('popupopen', { popup: { getElement: () => popup } }));

    const slot = popup.querySelector<HTMLElement>('[data-tide-slot]')!;
    await waitFor(() => expect(slot.textContent).toContain('Tide · above MSL'));
    expect(slot.textContent).toContain('last low');
    expect(api.fetchPointTide).toHaveBeenCalledWith(48.31, -122.61, null);
    popup.remove();
  });

  it('says the tide is unavailable when the request fails', async () => {
    vi.mocked(api.fetchPointTide).mockRejectedValueOnce(new Error('502'));
    render(<MapView {...baseProps} locations={[]} />);
    const { popup, slot } = openPopupWithSlot(48.23, -122.71);

    await waitFor(() => expect(slot.textContent).toContain('Tide unavailable'));
    expect(slot.textContent).not.toContain('Not for navigation');
    popup.remove();
  });

  it('stays silent over land', async () => {
    vi.mocked(api.fetchPointTide).mockResolvedValueOnce({
      ...tide,
      points: [],
      last_extreme: null,
      next_extreme: null,
    });
    render(<MapView {...baseProps} locations={[]} />);
    const { popup, slot } = openPopupWithSlot(48.26, -122.68);

    await waitFor(() => expect(api.fetchPointTide).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(slot.innerHTML).toBe('');
    popup.remove();
  });

  it('asks for no tide when the pop-up has no slot', () => {
    render(<MapView {...baseProps} locations={[]} />);
    const popup = document.createElement('div');
    document.body.append(popup);

    act(() => currentMap().fire('popupopen', { popup: { getElement: () => popup } }));

    expect(api.fetchPointTide).not.toHaveBeenCalled();
    popup.remove();
  });
});

describe('MapView barb pop-ups (SCRUM-126)', () => {
  it('binds the point values to its barb and still selects the point on click', async () => {
    const onGridPointSelect = vi.fn();
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48.75,
        longitude: -122.5,
        wind_speed_knots: 14,
        wind_direction_deg: 220,
        temperature_f: 53.6,
      },
    ]);
    render(
      <MapView
        {...baseProps}
        locations={[]}
        windOverlayVisible
        onGridPointSelect={onGridPointSelect}
        speedUnit="mph"
      />,
    );

    await waitFor(() => expect(markerAt(48.75, -122.5)).toBeDefined());
    const marker = markerAt(48.75, -122.5)!;
    // No second request: the pop-up reads the grid response the overlay already has.
    expect(marker.popupHtml).toContain('16.1 mph');
    expect(marker.popupHtml).toContain('54°F');

    marker.fire('click');
    expect(onGridPointSelect).toHaveBeenCalledWith(expect.objectContaining({ latitude: 48.75 }));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);
  });
});

describe('MapView saved-location markers', () => {
  it('calls the latest onSelectLocation when a marker is clicked, without rebuilding markers', () => {
    const loc = makeLocation();
    const locations = [loc]; // same array: only the handler changes between renders
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<MapView {...baseProps} locations={locations} onSelectLocation={first} />);
    expect(createdMarkers).toHaveLength(1);

    // A new handler identity (as App creates on every render) must not recreate markers.
    rerender(<MapView {...baseProps} locations={locations} onSelectLocation={second} />);
    expect(createdMarkers).toHaveLength(1);

    createdMarkers[0].fire('click');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(loc);
  });
});

describe('MapView saved-location marker updates (SCRUM-92)', () => {
  it('updates markers in place, and only adds or removes changed locations', async () => {
    const { makeForecast } = await import('../test/fixtures');
    const oak = makeLocation();
    const seattle = makeLocation({
      id: 2,
      name: 'Seattle, WA',
      latitude: 47.6,
      longitude: -122.3,
    });
    const { rerender } = render(<MapView {...baseProps} locations={[oak, seattle]} />);
    expect(createdMarkers).toHaveLength(2);
    const [oakMarker, seattleMarker] = createdMarkers;

    // New weather updates the existing markers' icon and popup.
    const weatherMap = { 1: makeForecast({}, { speed: 25 }) };
    rerender(<MapView {...baseProps} locations={[oak, seattle]} weatherMap={weatherMap} />);
    expect(createdMarkers).toHaveLength(2);
    expect(oakMarker.setIcon).toHaveBeenCalled();
    expect(oakMarker.popupHtml).toContain('25 kt');

    // Removing a location removes only its marker.
    rerender(<MapView {...baseProps} locations={[oak]} weatherMap={weatherMap} />);
    expect(seattleMarker.remove).toHaveBeenCalled();
    expect(oakMarker.remove).not.toHaveBeenCalled();
    expect(createdMarkers).toHaveLength(2);
  });

  it('removes its markers on unmount', () => {
    const { unmount } = render(<MapView {...baseProps} locations={[makeLocation()]} />);
    unmount();
    expect(createdMarkers[0].remove).toHaveBeenCalled();
  });
});

describe('MapView missing wind data (SCRUM-225)', () => {
  const barbMarkers = () =>
    createdMarkers.filter((marker) => ((marker.icon as { html?: string }).html ?? '').includes('data-wind-barb'));

  it('draws no barb and names the model when the whole view has no data', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: null,
        wind_direction_deg: null,
        temperature_f: null,
      },
      {
        latitude: 49,
        longitude: -121,
        wind_speed_knots: null,
        wind_direction_deg: null,
        temperature_f: null,
      },
    ]);
    render(<MapView {...baseProps} locations={[]} modelName="ECMWF IFS" windOverlayVisible />);

    await waitFor(() => expect(screen.getByTestId('no-wind-data-notice')).toBeTruthy());
    expect(screen.getByTestId('no-wind-data-notice').textContent).toContain('ECMWF IFS');
    expect(barbMarkers()).toHaveLength(0);
  });

  it('shows no notice when the view has wind data', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([
      {
        latitude: 48,
        longitude: -122,
        wind_speed_knots: 12,
        wind_direction_deg: 180,
        temperature_f: 55,
      },
    ]);
    render(<MapView {...baseProps} locations={[]} windOverlayVisible />);

    await waitFor(() => expect(barbMarkers()).toHaveLength(1));
    expect(screen.queryByTestId('no-wind-data-notice')).toBeNull();
  });

  it('shows a no-data marker and "No data" values for a location without wind', () => {
    const location = makeLocation({ id: 5 });
    const weather = makeForecast({
      location_id: 5,
      current: makePoint(0, 0, 0, {
        wind_speed_knots: null,
        wind_direction_deg: null,
        wind_gust_knots: null,
        temperature_c: null,
        temperature_f: null,
      }),
    });
    render(<MapView {...baseProps} locations={[location]} weatherMap={{ 5: weather }} />);

    const marker = createdMarkers.find((entry) =>
      ((entry.icon as { html?: string }).html ?? '').includes('No wind data'),
    );
    expect(marker).toBeTruthy();
    expect(marker!.popupHtml).toContain('No data');
    expect(marker!.popupHtml).not.toContain('32°F');
  });
});
