import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import App from './App';
import { STORAGE_KEYS } from './constants';
import { makeForecast, makeLocation } from './test/fixtures';
import { markerAt, resetLeafletMock, type MockMarker } from './test/leafletMock';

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

const [oak] = mockLocations;


/** Open the Preferences pop-up from the navbar gear (SCRUM-107); its chunk loads on first open. */
async function openPreferences() {
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  await screen.findByLabelText('Timezone');
}


/** Requests are cancellable: every data call receives `{ signal }`. */
const withSignal = expect.objectContaining({ signal: expect.any(AbortSignal) });


/** The icon HTML currently on a marker: the mock keeps it in step with setIcon. */
const iconHtml = (marker?: MockMarker) => ((marker?.icon as { html?: string } | undefined)?.html ?? '');


const gridPoint = {
  latitude: 48.78,
  longitude: -121.94,
  wind_speed_knots: 14,
  wind_direction_deg: 220,
  temperature_f: 53.6,
};

describe('App locations and preferences (SCRUM-92)', () => {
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

  it('fetches every saved location once on initial load (SCRUM-92)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('14 kt'));
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchAllWeather).toHaveBeenCalledTimes(1);
  });

  it('refreshes every saved location when the timezone changes (SCRUM-92)', async () => {
    render(<App />);
    await waitFor(() => expect(api.fetchAllWeather).toHaveBeenCalledWith('best_match', 'America/Los_Angeles', withSignal));
    vi.mocked(api.fetchAllWeather).mockClear();

    await openPreferences();
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'UTC' } });

    await waitFor(() => expect(api.fetchAllWeather).toHaveBeenCalledWith('best_match', 'UTC', withSignal));
    expect(api.fetchAllWeather).toHaveBeenCalledTimes(1);
  });

  it('does not rebuild saved-location markers when App re-renders with unchanged data (SCRUM-92)', async () => {
    const L = vi.mocked((await import('leaflet')).default);
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    await openPreferences(); // opening the modal re-renders App too
    const markerCalls = L.marker.mock.calls.length;

    // Changing the direction display re-renders App (new handler identities) but changes
    // nothing about the saved-location markers.
    fireEvent.change(screen.getByLabelText('Wind direction display'), { target: { value: 'cardinal' } });
    await waitFor(() =>
      expect((screen.getByLabelText('Wind direction display') as HTMLSelectElement).value).toBe('cardinal'),
    );

    expect(L.marker.mock.calls.length).toBe(markerCalls);
  });

  it('looks a searched place up and selects it without saving it (SCRUM-344)', async () => {
    const geocode = {
      name: 'Miami',
      latitude: 25.7617,
      longitude: -80.1918,
      admin1: 'Florida',
      country: 'United States',
      display_name: 'Miami, Florida, United States',
    };
    vi.mocked(api.searchGeocode).mockResolvedValue([geocode]);
    vi.mocked(api.fetchPointWeather).mockResolvedValue(
      makeForecast({
        location_id: -1,
        location_name: 'Miami',
        latitude: geocode.latitude,
        longitude: geocode.longitude,
      }),
    );

    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    const input = screen.getByPlaceholderText('Find location (e.g. Seattle, Paris)...');
    fireEvent.change(input, { target: { value: 'Miami' } });
    fireEvent.click(await screen.findByText('Miami'));

    await waitFor(() => expect(iconHtml(markerAt(geocode.latitude, geocode.longitude))).toContain('scale-110'));
    expect(markerAt(geocode.latitude, geocode.longitude)!.openPopup).toHaveBeenCalledTimes(1);
    // Its pop-up comes from the point endpoint, and the saved rows are still the only ones listed.
    expect(api.fetchPointWeather).toHaveBeenCalledWith(
      geocode.latitude,
      geocode.longitude,
      'best_match',
      'America/Los_Angeles',
      expect.objectContaining({ time: null }),
    );
    expect(api.fetchAllWeather).toHaveBeenCalledTimes(1);
    // Saving is not merely unused: it is gone from the client (SCRUM-344).
    expect('addLocation' in api).toBe(false);
  });

  it('shows saved-location popups in the selected units (SCRUM-92)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('14 kt'));

    await openPreferences();
    fireEvent.click(screen.getByRole('radio', { name: '°C' }));
    // The temperature unit no longer changes the speed unit (SCRUM-107).
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('°C'));
    expect(markerAt(oak.latitude, oak.longitude)!.popupHtml).toContain('14 kt');

    fireEvent.change(screen.getByLabelText('Wind speed'), { target: { value: 'kmh' } });
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('25.9 km/h'));
    const popup = markerAt(oak.latitude, oak.longitude)!.popupHtml!;
    expect(popup).toContain('°C');
    expect(popup).not.toContain('°F');
    expect(popup).not.toContain(' kt');
  });

  it('applies saved preferences on first render (SCRUM-107)', async () => {
    localStorage.setItem(STORAGE_KEYS.speedUnit, 'kmh');
    localStorage.setItem(STORAGE_KEYS.timezone, 'UTC');
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)?.popupHtml).toContain('25.9 km/h'));
    expect(api.fetchAllWeather).toHaveBeenCalledWith('best_match', 'UTC', withSignal);
  });

  it('opens and closes the Preferences pop-up from the navbar gear (SCRUM-107)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());
    expect(screen.queryByLabelText('Timezone')).toBeNull();

    await openPreferences();
    expect(screen.getByLabelText('Timezone')).toBeTruthy();
    fireEvent.click(screen.getByText('Done'));
    expect(screen.queryByLabelText('Timezone')).toBeNull();
  });

  it('shows the app version from the VERSION file in the navbar (SCRUM-91)', async () => {
    const { APP_VERSION } = await import('./version');
    render(<App />);
    const badge = await screen.findByTestId('app-version');
    expect(badge.textContent?.trim()).toBe(`v${APP_VERSION}`);
  });
});
