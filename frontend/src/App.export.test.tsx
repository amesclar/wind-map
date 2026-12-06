import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import App from './App';
import { STORAGE_KEYS } from './constants';
import { makeForecast, makeLocation } from './test/fixtures';
import { markerAt, resetLeafletMock } from './test/leafletMock';

vi.mock('leaflet', () => import('./test/leafletMock'));

// The capture itself is covered by captureMap.test; here only the wiring matters (SCRUM-116).
vi.mock('./utils/captureMap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/captureMap')>()),
  saveMapImage: vi.fn().mockResolvedValue(undefined),
  captureMapCanvas: vi.fn().mockResolvedValue({ width: 10, height: 10 }),
}));

// jsdom has no map tiles; the range loop's tile wait is the wiring under test, not tile timing.
vi.mock('./utils/captureDom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/captureDom')>()),
  waitForTiles: vi.fn().mockResolvedValue(undefined),
}));

// The page layout is covered by pdfExport.test; here only the wiring matters (SCRUM-117).
vi.mock('./utils/pdfExport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils/pdfExport')>()),
  saveMapPdf: vi.fn().mockResolvedValue(undefined),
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

import { captureMapCanvas, saveMapImage } from './utils/captureMap';
import { saveMapPdf } from './utils/pdfExport';
import { saveRangeImages, saveRangePdf } from './utils/rangeOutput';
import { buildWindColorScale } from '@chart-render/windColorScale';
import * as api from './api/client';


// A three-frame range export waits 750 ms between frames (SCRUM-332), and jsdom on a loaded CI
// runner stretches that plus its readiness polls well past the 5 s these waits used to allow, so one
// range test failed on a rerun (SCRUM-336).
const RANGE_EXPORT_WAIT_MS = 15_000;
// Vitest's default 5 s test timeout is shorter than the paced export itself, so a range test could
// time out before any of its waits elapsed (SCRUM-336).
const RANGE_TIMEOUT_MS = 20_000;
const itRange = (name: string, fn: () => Promise<void>) => it(name, fn, RANGE_TIMEOUT_MS);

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


const gridPoint = {
  latitude: 48.78,
  longitude: -121.94,
  wind_speed_knots: 14,
  wind_direction_deg: 220,
  temperature_f: 53.6,
};

describe('App export wiring (SCRUM-116)', () => {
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

  it('saves the visible hour as an image with its header, legend and footer (SCRUM-116)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByLabelText('Next hour'));
    await waitFor(() =>
      expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toMatch(/T\d{2}:00:00\.000Z$/),
    );

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveMapImage)).toHaveBeenCalledTimes(1));
    const [element, content, options] = vi.mocked(saveMapImage).mock.calls[0];
    expect(element).toBe(screen.getByTestId('map-canvas'));
    expect(options).toEqual({ format: 'png', quality: 0.92 });
    expect(content.fileName).toMatch(/^best_match_\d{4}-\d{2}-\d{2}_\d{4}[A-Za-z0-9]+\.png$/);
    expect(content.header.lines[0].startsWith('Forecast hour')).toBe(true);
    expect(content.header.lines[1]).toContain('Open-Meteo');
    expect(content.footer).toContain('Wind Map v');
    expect(content.barbs.map((entry) => entry.knots)).toEqual([0, 5, 10, 15, 20, 50]);
    expect(content.temperatures.length).toBeGreaterThan(0);
    expect(content.windColorScale).toBeUndefined(); // the gradient is off by default
    // The dialog closes once the file is handed to the browser.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('passes the shared wind speed scale to the export when the gradient is on (SCRUM-165)', async () => {
    localStorage.setItem(STORAGE_KEYS.windColorOverlayVisible, 'true');
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveMapImage)).toHaveBeenCalledTimes(1));
    const [, content] = vi.mocked(saveMapImage).mock.calls[0];
    expect(content.windColorScale).toEqual(buildWindColorScale('knots'));
  });

  it('exports with the edited file name, cleaned of reserved characters (SCRUM-162)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.change(await screen.findByLabelText('File name'), { target: { value: 'my/map: 2026.png' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveMapImage)).toHaveBeenCalledTimes(1));
    const [, content] = vi.mocked(saveMapImage).mock.calls[0];
    expect(content.fileName).toBe('mymap 2026.png');
  });

  it('exports the darker chart ramp in the legend on the Seamap base (SCRUM-206)', async () => {
    localStorage.setItem(STORAGE_KEYS.tileLayer, 'seamap');
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveMapImage)).toHaveBeenCalledTimes(1));
    const [, content] = vi.mocked(saveMapImage).mock.calls[0];
    const [{ temperatureBands }] = await Promise.all([import('./utils/mapExport')]);
    expect(content.temperatures).toEqual(temperatureBands('imperial', true));
  });

  it('exports the current view as a single-page PDF in the chosen size and orientation (SCRUM-117)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(await screen.findByRole('radio', { name: /PDF/ }));
    expect(((await screen.findByTestId('export-file-name')) as HTMLInputElement).value).toMatch(/\.pdf$/);

    fireEvent.click(screen.getByRole('radio', { name: /A4/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveMapPdf)).toHaveBeenCalledTimes(1));
    const [element, content, options] = vi.mocked(saveMapPdf).mock.calls[0];
    expect(element).toBe(screen.getByTestId('map-canvas'));
    expect(options).toEqual({ fileName: content.fileName, pageSize: 'a4', orientation: 'landscape' });
    expect(content.fileName).toMatch(/^best_match_\d{4}-\d{2}-\d{2}_\d{4}[A-Za-z0-9]+\.pdf$/);
    expect(vi.mocked(saveMapImage)).not.toHaveBeenCalled();
  });

  it('reports a failed single-view export in the dialog and keeps its options (SCRUM-241)', async () => {
    vi.mocked(saveMapPdf).mockRejectedValueOnce(
      new Error('The PDF library could not be loaded. Reload the page and try again.'),
    );
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(await screen.findByRole('radio', { name: /PDF/ }));
    const name = ((await screen.findByTestId('export-file-name')) as HTMLInputElement).value;
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Reload the page and try again');
    // The dialog stays open with the chosen options, and Export is usable again without a retry.
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(((await screen.findByTestId('export-file-name')) as HTMLInputElement).value).toBe(name);
    expect((await screen.findByRole('radio', { name: /PDF/ })).getAttribute('aria-checked')).toBe('true');
    expect(((await screen.findByRole('button', { name: 'Export' })) as HTMLButtonElement).disabled).toBe(false);
    expect(vi.mocked(saveMapPdf)).toHaveBeenCalledTimes(1);
  });

  itRange('captures one frame per hour for a range, saves one ZIP and restores the hour (SCRUM-155, SCRUM-156)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(screen.getByRole('radio', { name: /^Range/ }));
    // The dialog opens on the forecast window's first three times (SCRUM-332).
    expect(screen.getByTestId('range-summary').textContent).toMatch(/^3 captures: /);
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    // Two 750 ms pace gaps sit between the three frames (SCRUM-332).
    await waitFor(() => expect(vi.mocked(saveRangeImages)).toHaveBeenCalledTimes(1), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    const [frames, options] = vi.mocked(saveRangeImages).mock.calls[0];
    expect(frames).toHaveLength(3);
    expect(options).toEqual({
      modelId: 'best_match',
      timezone: 'America/Los_Angeles',
      format: 'png',
      jpegQuality: 0.92,
    });
    expect(vi.mocked(saveRangePdf)).not.toHaveBeenCalled();

    // One composed frame per hour, each with that hour's header; the capture saw each hour once.
    const contents = vi.mocked(captureMapCanvas).mock.calls.map(([, content]) => content);
    expect(contents).toHaveLength(3);
    expect(new Set(contents.map((content) => content.header.title)).size).toBe(3);
    expect(contents.every((content) => content.header.lines[0].startsWith('Forecast hour'))).toBe(true);
    expect(contents.every((content) => content.fileName.startsWith('best_match_'))).toBe(true);

    // Back on the live hour that was showing before the export.
    await waitFor(() => expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toBeNull(), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: RANGE_EXPORT_WAIT_MS });
  });

  itRange('saves a range as one multi-page PDF with the chosen page size (SCRUM-156)', async () => {
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(screen.getByRole('radio', { name: /^Range/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /PDF/ }));
    fireEvent.click(screen.getByRole('radio', { name: /A4/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(vi.mocked(saveRangePdf)).toHaveBeenCalledTimes(1), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    const [frames, options] = vi.mocked(saveRangePdf).mock.calls[0];
    expect(frames).toHaveLength(3);
    expect(options).toEqual({
      modelId: 'best_match',
      timezone: 'America/Los_Angeles',
      pageSize: 'a4',
      orientation: 'landscape',
    });
    expect(vi.mocked(saveRangeImages)).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: RANGE_EXPORT_WAIT_MS });
  });

  itRange('stops a range on cancel, downloads nothing and restores the original hour (SCRUM-155)', async () => {
    vi.mocked(captureMapCanvas).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ width: 10, height: 10 } as unknown as HTMLCanvasElement), 50)),
    );
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(screen.getByRole('radio', { name: /^Range/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Stop capturing' }));

    // The abort is noticed after the frame in progress, which sits behind the 750 ms pace gap.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop capturing' })).toBeNull(), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    expect(vi.mocked(saveRangeImages)).not.toHaveBeenCalled();
    expect(vi.mocked(saveRangePdf)).not.toHaveBeenCalled();
    await waitFor(() => expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toBeNull(), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
  });

  itRange('names a failing range hour, offers the captured frames and restores the hour (SCRUM-155)', async () => {
    vi.mocked(captureMapCanvas)
      .mockResolvedValueOnce({ width: 10, height: 10 } as unknown as HTMLCanvasElement)
      .mockRejectedValueOnce(new Error('canvas failed'));
    render(<App />);
    await waitFor(() => expect(markerAt(oak.latitude, oak.longitude)).toBeDefined());

    fireEvent.click(screen.getByTitle('Export map image'));
    fireEvent.click(screen.getByRole('radio', { name: /^Range/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Export' }));

    await waitFor(() => expect(screen.getByTestId('range-error')).toBeTruthy(), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    const error = screen.getByTestId('range-error');
    expect(error.textContent).toContain('Could not capture');
    expect(error.textContent).toContain('canvas failed');
    expect(vi.mocked(saveRangeImages)).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save captured frames (1)' }));
    await waitFor(() => expect(vi.mocked(saveRangeImages)).toHaveBeenCalledTimes(1), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
    expect(vi.mocked(saveRangeImages).mock.calls[0][0]).toHaveLength(1);
    await waitFor(() => expect(vi.mocked(api.fetchWindGrid).mock.calls.at(-1)?.[0].time).toBeNull(), {
      timeout: RANGE_EXPORT_WAIT_MS,
    });
  });
});
