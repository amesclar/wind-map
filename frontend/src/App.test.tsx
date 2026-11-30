import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

vi.mock('leaflet', () => import('./test/leafletMock'));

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

import * as api from './api/client';

describe('app shell (SCRUM-389, SCRUM-393)', () => {
  afterEach(() => {
    // jsdom has no visual viewport; the fake this suite installs must not leak.
    delete (window as unknown as { visualViewport?: unknown }).visualViewport;
    document.documentElement.removeAttribute('style');
  });

  it('pins the shell to the visible window so the top bar cannot scroll away', () => {
    (api.fetchAppConfig as any).mockResolvedValue({});
    (api.fetchModels as any).mockResolvedValue([]);
    (api.fetchLocations as any).mockResolvedValue([]);
    (api.fetchAllWeather as any).mockResolvedValue([]);
    (api.fetchModelAvailability as any).mockResolvedValue({
      model: 'best_match',
      run_utc: null,
      available_utc: null,
      next_available_utc: null,
    });
    (api.parseQuotaExhausted as any).mockReturnValue(null);
    (api.fetchWindGrid as any).mockResolvedValue([]);

    // iOS leaves the visual viewport scrolled inside the layout viewport after the feedback
    // keyboard closes (SCRUM-393), so the shell reads the visible window's box instead.
    const viewport = Object.assign(new EventTarget(), { height: 678, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });

    const { container } = render(<App />);

    // Sized viewports still scrolled on iOS; `.app-shell` pins the shell with position: fixed,
    // and the CSS places it from the visible window's top and height.
    expect(container.firstElementChild?.className).toContain('app-shell');
    expect(document.documentElement.style.getPropertyValue('--vv-height')).toBe('678px');
  });
});

describe('startup (SCRUM-284)', () => {
  it('starts the independent requests together instead of in series', async () => {
    // The config request is held open: a serial startup would not call fetchModels until it
    // answered, so the wait below is the assertion.
    let releaseConfig: () => void = () => {};
    const configPending = new Promise<void>((resolve) => {
      releaseConfig = resolve;
    });
    (api.fetchAppConfig as any).mockImplementation(async () => {
      await configPending;
      return {};
    });
    (api.fetchModels as any).mockResolvedValue([]);
    (api.fetchLocations as any).mockResolvedValue([]);
    // Self-contained since the split (SCRUM-377): this test used to inherit the other describe's
    // stubs, which a separate file cannot do.
    (api.fetchAllWeather as any).mockResolvedValue([]);
    (api.fetchModelAvailability as any).mockResolvedValue({
      model: 'best_match',
      run_utc: null,
      available_utc: null,
      next_available_utc: null,
    });
    (api.parseQuotaExhausted as any).mockReturnValue(null);
    (api.fetchWindGrid as any).mockResolvedValue([]);

    render(<App />);

    await waitFor(() => expect(api.fetchModels).toHaveBeenCalled());
    await waitFor(() => expect(api.fetchLocations).toHaveBeenCalled());
    expect(api.fetchAppConfig).toHaveBeenCalledTimes(1);

    releaseConfig();
  });
});
