/**
 * Default API handlers for the frontend suite (SCRUM-365): one entry per backend router, answering
 * the happy path with the same payload shapes the server checks in. Tests start from these and
 * override only the route they are about with `server.use(...)`.
 *
 * Mocking happens at the request layer, so a test exercises the real `src/api/client.ts` — a change
 * to a query parameter or a response field breaks these handlers instead of a dozen hand-built
 * `fetch` stubs. `leafletMock.ts` stays: MSW replaces request mocking, not the map surface.
 */

import { http, HttpResponse } from 'msw';
import type {
  AppConfig,
  CurrentGridResponse,
  FeedbackResult,
  GeocodeResult,
  GridWindPoint,
  ModelAvailability,
  TidePointResponse,
  WaveGridResponse,
  WavePointResponse,
  WeatherModelInfo,
} from '../../types';
import { makeForecast, makeLocation } from '../fixtures';

/** Timestamp every fixture sits at, so a handler and a test agree on the hour. */
export const FIXTURE_TIME = '2026-11-29T12:00';

export const GRID_POINTS: GridWindPoint[] = [
  { latitude: 47.0, longitude: -123.0, wind_speed_knots: 10.0, wind_direction_deg: 180.0 },
  { latitude: 47.0, longitude: -122.0, wind_speed_knots: 12.5, wind_direction_deg: 220.0 },
  { latitude: 49.0, longitude: -123.0, wind_speed_knots: 15.0, wind_direction_deg: 270.0 },
  { latitude: 49.0, longitude: -122.0, wind_speed_knots: 20.0, wind_direction_deg: 0.0 },
];

export const CURRENT_GRID: CurrentGridResponse = {
  time: FIXTURE_TIME,
  points: [
    { latitude: 47.0, longitude: -123.0, velocity_knots: 0.8, direction_deg: 95.0 },
    { latitude: 49.0, longitude: -123.0, velocity_knots: 1.2, direction_deg: 110.0 },
  ],
};

export const WAVE_GRID: WaveGridResponse = {
  time: FIXTURE_TIME,
  points: [
    { latitude: 47.0, longitude: -123.0, height_m: 1.4, direction_deg: 265.0, period_s: 7.5 },
    { latitude: 49.0, longitude: -123.0, height_m: 2.1, direction_deg: 280.0, period_s: 9.0 },
  ],
};

export const WAVE_POINT: WavePointResponse = {
  latitude: 48.29,
  longitude: -122.6,
  horizon_hours: 2,
  points: [
    { time: FIXTURE_TIME, height_m: 1.4, direction_deg: 265.0, period_s: 7.5 },
    { time: '2026-11-29T13:00', height_m: 1.6, direction_deg: 268.0, period_s: 8.0 },
  ],
};

export const TIDE_POINT: TidePointResponse = {
  latitude: 48.29,
  longitude: -122.6,
  datum: 'MSL',
  unit: 'm',
  hour: FIXTURE_TIME,
  points: [],
  last_extreme: null,
  next_extreme: null,
  next_extreme_after: null,
};

export const MODELS: WeatherModelInfo[] = [
  {
    id: 'best_match',
    name: 'Best match',
    update_hours: 1,
    update_cycles_utc: [0],
    horizon_hours: 168,
    last_run_utc: '2026-11-29T09:00:00Z',
    next_run_utc: '2026-11-29T10:00:00Z',
  },
];

export const MODEL_AVAILABILITY: ModelAvailability = {
  model: 'best_match',
  run_utc: '2026-11-29T09:00:00Z',
  available_utc: '2026-11-29T09:30:00Z',
  next_available_utc: '2026-11-29T10:30:00Z',
};

export const APP_CONFIG: AppConfig = {
  carto_api_key: '',
  feedback_enabled: true,
  google_satellite_enabled: false,
};

export const FEEDBACK_RESULT: FeedbackResult = {
  issue_key: 'SCRUM-999',
  issue_url: 'https://nehes.atlassian.net/browse/SCRUM-999',
};

export const GEOCODE_RESULTS: GeocodeResult[] = [
  {
    name: 'Seattle',
    latitude: 47.6062,
    longitude: -122.3321,
    admin1: 'Washington',
    country: 'United States',
    display_name: 'Seattle, Washington, United States',
  },
];

export const GOOGLE_SESSION = {
  session: 'session-token',
  expiry: 1_800_000_000,
  tile_url: 'https://tile.example/{z}/{x}/{y}.png?session=session-token',
  attribution: '&copy; Google',
};

/**
 * The default routes. `/api/health` and `/api/weather/quota` are here for completeness: the client
 * does not call them today, but a test that reaches for them gets a real answer instead of an
 * "unhandled request" failure.
 */
export const handlers = [
  http.get('*/api/weather/grid', () => HttpResponse.json(GRID_POINTS)),
  http.get('*/api/currents/grid', () => HttpResponse.json(CURRENT_GRID)),
  http.get('*/api/currents/point', () => HttpResponse.json({ latitude: 48.29, longitude: -122.6, time: FIXTURE_TIME, points: [] })),
  http.get('*/api/waves/grid', () => HttpResponse.json(WAVE_GRID)),
  http.get('*/api/waves/point', () => HttpResponse.json(WAVE_POINT)),
  http.get('*/api/tides/point', () => HttpResponse.json(TIDE_POINT)),
  http.get('*/api/geocode', () => HttpResponse.json(GEOCODE_RESULTS)),
  http.get('*/api/weather/models', () => HttpResponse.json(MODELS)),
  http.get('*/api/weather/models/:model/availability', () => HttpResponse.json(MODEL_AVAILABILITY)),
  http.get('*/api/weather/point', () => HttpResponse.json(makeForecast({ location_id: 0, location_name: '48.29°N, 122.60°W' }))),
  http.get('*/api/weather/all', () => HttpResponse.json([makeForecast()])),
  http.get('*/api/weather', () => HttpResponse.json(makeForecast())),
  http.get('*/api/weather/quota', () => HttpResponse.json({ used: 0, limit: 600, reset_at: null })),
  http.get('*/api/config', () => HttpResponse.json(APP_CONFIG)),
  http.get('*/api/health', () => HttpResponse.json({ status: 'ok', version: '0.0.0-test' })),
  http.get('*/api/locations', () => HttpResponse.json([makeLocation()])),
  http.post('*/api/locations', async ({ request }) => {
    const body = (await request.json()) as Partial<ReturnType<typeof makeLocation>>;
    return HttpResponse.json(makeLocation({ id: 2, ...body }), { status: 201 });
  }),
  http.post('*/api/feedback', () => HttpResponse.json(FEEDBACK_RESULT, { status: 201 })),
  http.get('*/api/map/google-session', () => HttpResponse.json(GOOGLE_SESSION)),
];
