import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import App from './App';
import { RANGE_FRAME_TIMEOUT_MS } from './hooks/useMapExport';
import type { GridWindPoint } from './api/client';
import { STORAGE_KEYS } from './constants';
import { makeForecast, makeLocation } from './test/fixtures';
import { currentMap, markerAt, resetLeafletMock, type MockMarker } from './test/leafletMock';

vi.mock('leaflet', () => import('./test/leafletMock'));

// The capture itself is covered by captureMap.test; here only the wiring matters (SCRUM-116).
vi.mock('./utils/captureMap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/captureMap')>()),
  saveMapImage: vi.fn().mockResolvedValue(undefined),
  captureMapCanvas: vi.fn().mockResolvedValue({ width: 10, height: 10 }),
}));

// Whole-range outputs are covered by rangeOutput.test; here only the wiring (SCRUM-156).
vi.mock('./utils/rangeOutput', () => ({
  saveRangeImages: vi.fn().mockResolvedValue(undefined),
  saveRangePdf: vi.fn().mockResolvedValue(undefined),
}));

// Only the looked-up place needs a per-point forecast (SCRUM-344); the saved markers come from
// fetchAllWeather, so fetchWeather stays unused.
vi.mock('./api/client', () => ({
  fetchLocations: vi.fn(),
  fetchPointWeather: vi.fn(),
  fetchModels: vi.fn(),
  fetchModelAvailability: vi.fn(),
  fetchAllWeather: vi.fn(),
  fetchAppConfig: vi.fn(),
  searchGeocode: vi.fn(),
  fetchWindGrid: vi.fn(),
  parseQuotaExhausted: vi.fn(),
  submitFeedback: vi.fn(),
}));

import { captureMapCanvas } from './utils/captureMap';
import { saveRangeImages, saveRangePdf } from './utils/rangeOutput';
import { formatQuotaReset } from './components/QuotaWarningDialog';
import * as api from './api/client';

const mockLocations = [
  makeLocation(),
  makeLocation({ id: 2, name: 'Seattle, WA', latitude: 47.6062, longitude: -122.3321, is_default: false }),
];

const oakForecast = makeForecast({}, { speed: 14, gust: 22 });
const seattleForecast = makeForecast(
  { location_id: 2, location_name: 'Seattle, WA', latitude: 47.6062, longitude: -122.3321, cached: true },
  { speed: 20, gust: 30 },
);

const [oak, seattle] = mockLocations;


/** Open the Preferences pop-up from the navbar gear (SCRUM-107); its chunk loads on first open. */
async function openPreferences() {
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  await screen.findByLabelText('Close preferences');
}


/** The icon HTML currently on a marker: the mock keeps it in step with setIcon. */
const iconHtml = (marker?: MockMarker) => ((marker?.icon as { html?: string } | undefined)?.html ?? '');


/** Pan so the overlay reloads the grid with `point`, then click that point's barb. */
async function clickGridPoint(point: GridWindPoint): Promise<MockMarker> {
  vi.mocked(api.fetchWindGrid).mockResolvedValue([point]);
  const map = currentMap();
  // New bounds give a new fetch key, so the grid reloads.
  map.bounds = { south: 46.0, north: 50.0, west: -124.0, east: -120.0 };
  map.fire('moveend');
  let marker: MockMarker | undefined;
  await waitFor(() => {
    marker = markerAt(point.latitude, point.longitude);
    expect(marker).toBeDefined();
  });
  marker!.fire('click');
  return marker!;
}


const gridPoint = {
  latitude: 48.78,
  longitude: -121.94,
  wind_speed_knots: 14,
  wind_direction_deg: 220,
  temperature_f: 53.6,
};

describe('App map integration (SCRUM-126)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLeafletMock();

    // Ensure geolocation doesn't hang in tests
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    (api.fetchLocations as any).mockResolvedValue(mockLocations);
    (api.fetchModels as any).mockResolvedValue([
      {
        id: 'best_match',
        name: 'Open-Meteo',
        update_hours: 1,
        update_cycles_utc: Array.from({ length: 24 }, (_, i) => i),
        horizon_hours: 168,
        last_run_utc: '2026-11-23T12:00:00Z',
        next_run_utc: '2026-11-23T18:00:00Z',
      },
    ]);
    // best_match has no single upstream run, so the run line keeps the derived cycle (SCRUM-256).
    (api.fetchModelAvailability as any).mockResolvedValue({
      model: 'best_match',
      run_utc: null,
      available_utc: null,
      next_available_utc: null,
    });
    (api.fetchAppConfig as any).mockResolvedValue({});
    (api.fetchAllWeather as any).mockResolvedValue([oakForecast, seattleForecast]);
    vi.mocked(api.parseQuotaExhausted).mockReturnValue(null);
    // The range loop's readiness signal needs points that name the hour that was requested; the
    // live view starts with no barbs so the grid-click tests control their own responses.
    (api.fetchWindGrid as any).mockImplementation(async (params: { time?: string | null }) =>
      params.time ? [{ ...gridPoint, time: params.time }] : [],
    );
    (captureMapCanvas as any).mockReset();
    (captureMapCanvas as any).mockResolvedValue({ width: 10, height: 10 });
    vi.mocked(saveRangeImages).mockClear();
    vi.mocked(saveRangePdf).mockClear();
  });

  it('allows each range hour 60 s for its grid data (SCRUM-164)', () => {
    expect(RANGE_FRAME_TIMEOUT_MS).toBe(60_000);
  });
  it('labels the map button with the selected base map (SCRUM-326)', async () => {
    localStorage.removeItem(STORAGE_KEYS.tileLayer);
    render(<App />);

    // SCRUM-301: CARTO is the base a fresh browser starts on.
    await waitFor(() =>
      expect(screen.getByTestId('map-settings-button').textContent).toContain('CARTO'),
    );

    fireEvent.click(screen.getByTestId('map-settings-button'));
    const chart = (await screen.findByTestId('tile-layer-paper-chart')).querySelector('input')!;
    fireEvent.click(chart);

    await waitFor(() =>
      expect(screen.getByTestId('map-settings-button').textContent).toContain('NOAA'),
    );
    localStorage.removeItem(STORAGE_KEYS.tileLayer);
  });

  it('opens without selecting a location or opening a pop-up (SCRUM-248)', async () => {
    render(<App />);

    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    // Without geolocation the first saved location is only focused, never selected.
    await waitFor(() =>
      expect(currentMap().flyTo).toHaveBeenCalledWith(
        [oak.latitude, oak.longitude],
        13,
        expect.any(Object),
      ),
    );
    expect(iconHtml(markerAt(oak.latitude, oak.longitude))).not.toContain('scale-110');
    expect(iconHtml(markerAt(seattle.latitude, seattle.longitude))).not.toContain('scale-110');
    expect(markerAt(oak.latitude, oak.longitude)!.openPopup).not.toHaveBeenCalled();
    expect(markerAt(seattle.latitude, seattle.longitude)!.openPopup).not.toHaveBeenCalled();

    // The timeline drawer is gone (SCRUM-126).
    expect(screen.queryByTestId('timeline-drawer')).toBeNull();

    const mapWrapper = screen.getByTestId('map-canvas').parentElement as HTMLElement;
    expect(mapWrapper.className.split(/\s+/)).toContain('isolate');
  });

  it('centres on the current location without selecting or saving it (SCRUM-248, SCRUM-344)', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      value: {
        getCurrentPosition: (ok: (position: unknown) => void) =>
          ok({ coords: { latitude: 48.1, longitude: -122.4 } }),
      },
      configurable: true,
      writable: true,
    });

    render(<App />);

    await waitFor(() =>
      expect(currentMap().flyTo).toHaveBeenCalledWith(
        [48.1, -122.4],
        13,
        expect.any(Object),
      ),
    );
    // Startup frames the map only: no marker is drawn there and nothing is written (SCRUM-344).
    expect(markerAt(48.1, -122.4)).toBeUndefined();
    expect(markerAt(oak.latitude, oak.longitude)!.openPopup).not.toHaveBeenCalled();
    expect('addLocation' in api).toBe(false);
  });

  it('shows the feedback button only when the server enables it, and opens the form (SCRUM-179)', async () => {
    (api.fetchAppConfig as any).mockResolvedValue({ feedback_enabled: true });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByRole('dialog', { name: 'Send feedback' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Send feedback' })).toBeNull();
  });

  it('hides the feedback button when the server has no Jira configuration (SCRUM-179)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    expect(screen.queryByRole('button', { name: 'Send feedback' })).toBeNull();
  });

  it('warns once when the grid quota is exhausted, naming the reset time (SCRUM-170)', async () => {
    localStorage.setItem(STORAGE_KEYS.windColorOverlayVisible, 'true');
    vi.mocked(api.parseQuotaExhausted).mockReturnValue({ resetAt: '2026-11-24T00:00:29Z' });
    vi.mocked(api.fetchWindGrid).mockRejectedValue(new Error('quota reached'));

    render(<App />);

    await waitFor(() => expect(screen.getByTestId('quota-warning')).toBeTruthy());
    const reset = formatQuotaReset('2026-11-24T00:00:29Z', 'America/Los_Angeles');
    expect(reset).toContain('4:00 PM');
    expect(screen.getByText(`Wind data should return at ${reset}.`)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByTestId('quota-warning')).toBeNull());

    // The same quota window must not reopen the dismissed dialog on the next grid failure.
    const map = currentMap();
    map.bounds = { south: 46.0, north: 50.0, west: -124.0, east: -120.0 };
    map.fire('moveend');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByTestId('quota-warning')).toBeNull();
  });

  it('selects a saved location when its map marker is clicked', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(seattle.latitude, seattle.longitude)).toBeDefined());

    markerAt(seattle.latitude, seattle.longitude)!.fire('click');

    await waitFor(() => expect(iconHtml(markerAt(seattle.latitude, seattle.longitude))).toContain('scale-110'));
    expect(iconHtml(markerAt(oak.latitude, oak.longitude))).not.toContain('scale-110');
    expect(markerAt(seattle.latitude, seattle.longitude)!.openPopup).toHaveBeenCalledTimes(1);
  });

  it('highlights the clicked barb and opens its pop-up without another request (SCRUM-88)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    const marker = await clickGridPoint(gridPoint);

    await waitFor(() => expect(iconHtml(marker)).toContain('data-selected="true"'));
    // The pop-up comes from the grid response the overlay already holds.
    expect(marker.popupHtml).toContain('Wind point');
    expect(marker.popupHtml).toContain('14 kt');
    expect(marker.popupHtml).toContain('54°F');

    // Clicking again (or any other barb) reuses that grid response: no new request.
    const gridFetches = vi.mocked(api.fetchWindGrid).mock.calls.length;
    marker.fire('click');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(gridFetches);
  });

  it('clears the barb highlight when a saved location is selected after it (SCRUM-88 regression)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    const marker = await clickGridPoint(gridPoint);
    await waitFor(() => expect(iconHtml(marker)).toContain('data-selected="true"'));

    markerAt(seattle.latitude, seattle.longitude)!.fire('click');

    await waitFor(() => expect(iconHtml(marker)).toContain('data-selected="false"'));
    expect(iconHtml(markerAt(seattle.latitude, seattle.longitude))).toContain('scale-110');
  });

  it('shows barb pop-ups in the chosen units (SCRUM-126)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    await clickGridPoint(gridPoint);
    await waitFor(() => expect(markerAt(48.78, -121.94)?.popupHtml).toContain('14 kt'));

    await openPreferences();
    fireEvent.click(screen.getByRole('radio', { name: '°C' }));
    fireEvent.change(screen.getByLabelText('Wind speed'), { target: { value: 'kmh' } });

    await waitFor(() => {
      const popup = markerAt(48.78, -121.94)?.popupHtml ?? '';
      expect(popup).toContain('25.9 km/h');
      expect(popup).toContain('12°C');
    });
  });

  it('moves the whole map to the chosen forecast hour (SCRUM-127)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toBeNull();

    fireEvent.click(screen.getByLabelText('Next hour'));

    await waitFor(() =>
      expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toMatch(/T\d{2}:00:00\.000Z$/),
    );
    const time = vi.mocked(api.fetchWindGrid).mock.calls.at(-1)![0].time as string;
    await waitFor(() => expect(vi.mocked(api.fetchAllWeather).mock.calls.at(-1)?.[2]?.time).toBe(time));
    // Both pop-ups name the hour the values describe.
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('🕒'));

    fireEvent.click(screen.getByText('Now'));
    await waitFor(() => expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toBeNull());
  });
});
