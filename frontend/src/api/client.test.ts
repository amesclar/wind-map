import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GRID_POINTS } from '../test/msw/handlers';
import { delay, http, HttpResponse, server } from '../test/msw/server';
import {
  ApiError,
  fetchAppConfig,
  fetchPointWeather,
  fetchWindGrid,
  parseQuotaExhausted,
  parseRateLimited,
  requestFailure,
  searchGeocode,
} from './client';

// ---------------------------------------------------------------------------
// Request recording (SCRUM-365)
// ---------------------------------------------------------------------------

/**
 * The API answers through the shared MSW handlers, so nothing here builds a `Response`. What the
 * client sent is read from the server's own event stream, which is the only thing a hand-built
 * `fetch` stub used to give: the URL and the query it was asked for.
 */
let requests: string[] = [];

const record = ({ request }: { request: Request }) => {
  requests.push(request.url);
};

beforeEach(() => {
  requests = [];
  server.events.on('request:start', record);
});

afterEach(() => {
  server.events.removeListener('request:start', record);
});

/** The path and query of a recorded request, without the jsdom origin. */
function sent(requestUrl: string): string {
  const { pathname, search } = new URL(requestUrl);
  return `${pathname}${search}`;
}

const gridFailure = (body: Record<string, unknown>, status: number) =>
  http.get('*/api/weather/grid', () => HttpResponse.json(body, { status }));

// ---------------------------------------------------------------------------
// request timeout (SCRUM-522)
// ---------------------------------------------------------------------------

describe('a request that outlasts its timeout', () => {
  const params = {
    min_lat: 47.0,
    max_lat: 49.0,
    min_lon: -123.0,
    max_lon: -121.0,
    cols: 3,
    rows: 2,
  };

  it('fails with an ApiError the UI can show, not a hanging spinner', () => {
    const error = requestFailure(new DOMException('The operation timed out.', 'TimeoutError'), 'Failed');

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(408);
    expect(error.message).toContain('timed out');
  });

  it('leaves a network refusal as it is', () => {
    const refused = new TypeError('Failed to fetch');

    expect(requestFailure(refused, 'Failed')).toBe(refused);
    expect(requestFailure('a string', 'Failed').message).toBe('Failed');
  });

  it('lets the caller abort, which is not a timeout', async () => {
    const controller = new AbortController();
    controller.abort();

    const error = await fetchWindGrid(params, { signal: controller.signal }).catch(
      (err: unknown) => err,
    );

    expect((error as Error).name).toBe('AbortError');
  });
});

// ---------------------------------------------------------------------------
// fetchWindGrid
// ---------------------------------------------------------------------------

const BASE_PARAMS = {
  min_lat: 47.0,
  max_lat: 49.0,
  min_lon: -123.0,
  max_lon: -121.0,
  cols: 3,
  rows: 2,
};

describe('fetchWindGrid', () => {
  it('calls the correct endpoint', async () => {
    await fetchWindGrid(BASE_PARAMS);

    expect(sent(requests[0])).toContain('/api/weather/grid');
  });

  it('encodes all bbox and grid params in the query string', async () => {
    await fetchWindGrid(BASE_PARAMS);

    const url = sent(requests[0]);
    expect(url).toContain('min_lat=47');
    expect(url).toContain('max_lat=49');
    expect(url).toContain('min_lon=-123');
    expect(url).toContain('max_lon=-121');
    expect(url).toContain('cols=3');
    expect(url).toContain('rows=2');
  });

  it('defaults model to best_match when not provided', async () => {
    await fetchWindGrid(BASE_PARAMS);

    expect(sent(requests[0])).toContain('model=best_match');
  });

  it('forwards a custom model param', async () => {
    await fetchWindGrid({ ...BASE_PARAMS, model: 'gfs_seamless' });

    expect(sent(requests[0])).toContain('model=gfs_seamless');
  });

  it('returns the parsed JSON array on success', async () => {
    const result = await fetchWindGrid(BASE_PARAMS);

    expect(result).toHaveLength(GRID_POINTS.length);
    expect(result[0]).toMatchObject({
      latitude: 47.0,
      longitude: -123.0,
      wind_speed_knots: 10.0,
      wind_direction_deg: 180.0,
    });
  });

  it('throws on a non-OK response', async () => {
    server.use(gridFailure({ detail: 'Bad Gateway' }, 502));

    await expect(fetchWindGrid(BASE_PARAMS)).rejects.toThrow('Failed to fetch wind grid');
  });

  it('throws on a 422 validation error', async () => {
    server.use(gridFailure({ detail: 'Validation error' }, 422));

    await expect(fetchWindGrid(BASE_PARAMS)).rejects.toThrow('Failed to fetch wind grid');
  });

  it('carries the structured quota detail and reset time (SCRUM-170)', async () => {
    const detail = {
      code: 'open_meteo_quota_exhausted',
      message: 'Open-Meteo request limit reached',
      reset_at: '2026-11-24T00:00:29+00:00',
    };
    server.use(gridFailure({ detail }, 503));

    const err = await fetchWindGrid(BASE_PARAMS).catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err.detail).toEqual(detail);
    expect(parseQuotaExhausted(err)).toEqual({ resetAt: detail.reset_at });
  });

  it('returns null for quota errors that do not carry the marker (SCRUM-170)', async () => {
    server.use(gridFailure({ detail: 'Bad Gateway' }, 502));
    const err = await fetchWindGrid(BASE_PARAMS).catch((e) => e);
    expect(parseQuotaExhausted(err)).toBeNull();
  });

  it("carries this app's rate limit and the wait it asked for (SCRUM-351)", async () => {
    const detail = { code: 'rate_limited', message: 'Too many requests', retry_after: 12 };
    server.use(gridFailure({ detail }, 429));

    const err = await fetchWindGrid(BASE_PARAMS).catch((e) => e);

    expect(parseRateLimited(err)).toEqual({ retryAfterSeconds: 12 });
  });

  it('does not read a 503 quota error as a rate limit (SCRUM-351)', async () => {
    server.use(gridFailure({ detail: { code: 'open_meteo_quota_exhausted', reset_at: null } }, 503));

    const err = await fetchWindGrid(BASE_PARAMS).catch((e) => e);

    expect(parseRateLimited(err)).toBeNull();
  });

  it('propagates network errors', async () => {
    server.use(http.get('*/api/weather/grid', () => HttpResponse.error()));

    await expect(fetchWindGrid(BASE_PARAMS)).rejects.toThrow();
  });

  it('forwards an AbortSignal to fetch (SCRUM-92)', async () => {
    server.use(
      http.get('*/api/weather/grid', async () => {
        await delay(50);
        return HttpResponse.json(GRID_POINTS);
      }),
    );
    const controller = new AbortController();

    const pending = fetchWindGrid(BASE_PARAMS, { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

// ---------------------------------------------------------------------------
// fetchPointWeather
// ---------------------------------------------------------------------------

describe('fetchPointWeather', () => {
  it('calls the correct endpoint', async () => {
    await fetchPointWeather(48.29, -122.6);

    expect(sent(requests[0])).toContain('/api/weather/point');
  });

  it('encodes lat and lon in the query string', async () => {
    await fetchPointWeather(48.29, -122.6);

    const url = sent(requests[0]);
    expect(url).toContain('lat=48.29');
    expect(url).toContain('lon=-122.6');
  });

  it('defaults model to best_match', async () => {
    await fetchPointWeather(48.29, -122.6);

    expect(sent(requests[0])).toContain('model=best_match');
  });

  it('forwards the forecast hour so a looked-up place follows the selector (SCRUM-344)', async () => {
    await fetchPointWeather(48.29, -122.6, 'best_match', 'America/Los_Angeles', {
      time: '2026-11-23T12:00:00Z',
    });

    expect(sent(requests[0])).toContain('time=2026-11-23T12%3A00%3A00Z');
  });

  it('forwards custom model and timezone', async () => {
    await fetchPointWeather(48.29, -122.6, 'gfs_seamless', 'America/New_York');

    const url = sent(requests[0]);
    expect(url).toContain('model=gfs_seamless');
    expect(url).toContain('timezone=America%2FNew_York');
  });

  it('returns parsed forecast on success', async () => {
    const result = await fetchPointWeather(48.29, -122.6);

    expect(result.location_id).toBe(0);
    expect(result.location_name).toBe('48.29°N, 122.60°W');
    expect(result.current.wind_speed_knots).toBe(12);
  });

  it('throws on a non-OK response', async () => {
    server.use(http.get('*/api/weather/point', () => HttpResponse.json({ detail: 'error' }, { status: 502 })));

    await expect(fetchPointWeather(48.29, -122.6)).rejects.toThrow('Failed to fetch point weather');
  });

  it('propagates network errors', async () => {
    server.use(http.get('*/api/weather/point', () => HttpResponse.error()));

    await expect(fetchPointWeather(48.29, -122.6)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Shared request helper behaviour (SCRUM-92)
// ---------------------------------------------------------------------------

describe('API client errors and search (SCRUM-92)', () => {
  it('throws an ApiError carrying the HTTP status', async () => {
    server.use(http.get('*/api/weather/point', () => HttpResponse.json({ detail: 'not found' }, { status: 404 })));

    const err = await fetchPointWeather(48.29, -122.6).catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.message).toBe('Failed to fetch point weather');
  });

  it('searchGeocode returns [] without a request for short queries', async () => {
    expect(await searchGeocode(' a ')).toEqual([]);
    expect(requests).toHaveLength(0);
  });

  it('searchGeocode returns [] when the geocoder is down (502)', async () => {
    server.use(
      http.get('*/api/geocode', () =>
        HttpResponse.json({ detail: 'Failed to search locations with Open-Meteo' }, { status: 502 }),
      ),
    );

    expect(await searchGeocode('Seattle')).toEqual([]);
  });

  it('searchGeocode trims and encodes the query', async () => {
    await searchGeocode('  São Paulo ');

    expect(sent(requests[0])).toBe('/api/geocode?q=S%C3%A3o+Paulo');
  });

  it('fetchAppConfig returns {} on any failure', async () => {
    server.use(http.get('*/api/config', () => HttpResponse.error()));

    expect(await fetchAppConfig()).toEqual({});
  });
});
