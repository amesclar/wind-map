import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type L from 'leaflet';
import { gridDimensions, MAX_GRID_DIM, SLOW_BARB_SPACING_PX, useWindGrid } from './useWindGrid';
import * as api from '../api/client';
import type { GridWindPoint } from '../types';

// SCRUM-122: the grid hook lives in MapView, so its fetch behavior is tested here rather
// than through WindOverlay.
vi.mock('../api/client', () => ({ fetchWindGrid: vi.fn(), parseQuotaExhausted: vi.fn(), parseRateLimited: vi.fn() }));

/** Only bounds, size and event registration are used by the hook. */
function fakeMap() {
  const handlers: Record<string, () => void> = {};
  const state = {
    bounds: { south: 47, north: 49, west: -123, east: -121 },
    size: { x: 800, y: 600 },
  };
  const map = {
    getBounds: () => ({
      getSouth: () => state.bounds.south,
      getNorth: () => state.bounds.north,
      getWest: () => state.bounds.west,
      getEast: () => state.bounds.east,
    }),
    getSize: () => state.size,
    on: vi.fn((event: string, fn: () => void) => {
      handlers[event] = fn;
    }),
    off: vi.fn(),
  };
  return {
    map: map as unknown as L.Map,
    fire: (event: string) => handlers[event]?.(),
    setBounds: (bounds: typeof state.bounds) => {
      state.bounds = bounds;
    },
  };
}

const point = (lat: number): GridWindPoint => ({
  latitude: lat,
  longitude: -122,
  wind_speed_knots: 10,
  wind_direction_deg: 90,
  temperature_f: 60,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.mocked(api.fetchWindGrid).mockReset();
  vi.mocked(api.parseQuotaExhausted).mockReset().mockReturnValue(null);
  vi.mocked(api.parseRateLimited).mockReset().mockReturnValue(null);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('gridDimensions (SCRUM-92)', () => {
  it('uses one point per 80px, with a floor of 2 and the backend cap', () => {
    expect(gridDimensions({ x: 800, y: 600 })).toEqual({ cols: 10, rows: 8 });
    expect(gridDimensions({ x: 10, y: 10 })).toEqual({ cols: 2, rows: 2 });
    expect(gridDimensions({ x: 5000, y: 5000 })).toEqual({ cols: MAX_GRID_DIM, rows: MAX_GRID_DIM });
  });

  it('asks for fewer points on a metered or slow link (SCRUM-520)', () => {
    const phone = { x: 390, y: 844 };

    expect(gridDimensions(phone)).toEqual({ cols: 5, rows: 11 }); // 55 points at 80 px
    expect(gridDimensions(phone, SLOW_BARB_SPACING_PX)).toEqual({ cols: 3, rows: 7 }); // 21 points
  });

  it('takes a coarser spacing for the mid-gesture preview (SCRUM-196)', () => {
    expect(gridDimensions({ x: 1600, y: 800 }, 160)).toEqual({ cols: 10, rows: 5 });
    // The floor and the cap hold at any spacing.
    expect(gridDimensions({ x: 10, y: 10 }, 160)).toEqual({ cols: 2, rows: 2 });
    expect(gridDimensions({ x: 5000, y: 5000 }, 160)).toEqual({ cols: MAX_GRID_DIM, rows: MAX_GRID_DIM });
    // The same window at the default is the fine grid the settle request keeps.
    expect(gridDimensions({ x: 1600, y: 800 })).toEqual({ cols: 20, rows: 10 });
  });
});

describe('useWindGrid loading report (SCRUM-242)', () => {
  it('reports a view request as in flight until its points are accepted', async () => {
    const pending = deferred<GridWindPoint[]>();
    vi.mocked(api.fetchWindGrid).mockReturnValueOnce(pending.promise);
    const { map } = fakeMap();
    const onLoading = vi.fn();

    renderHook(() => useWindGrid(map, 'best_match', true, null, undefined, undefined, onLoading));

    await waitFor(() => expect(onLoading).toHaveBeenLastCalledWith(true));
    // The only "not loading" report so far is the mount one; nothing settles while in flight.
    const inFlightCalls = onLoading.mock.calls.length;
    expect(onLoading.mock.calls.filter(([loading]) => loading === false)).toHaveLength(1);

    pending.resolve([point(48)]);
    await waitFor(() => expect(onLoading).toHaveBeenLastCalledWith(false));
    expect(onLoading.mock.calls).toHaveLength(inFlightCalls + 1);
  });

  it('does not report an aborted request as finished while a newer one runs', async () => {
    const first = deferred<GridWindPoint[]>();
    const second = deferred<GridWindPoint[]>();
    vi.mocked(api.fetchWindGrid).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { map } = fakeMap();
    const onLoading = vi.fn();

    const { rerender } = renderHook(
      ({ model }: { model: string }) =>
        useWindGrid(map, model, true, null, undefined, undefined, onLoading),
      { initialProps: { model: 'best_match' } },
    );

    await waitFor(() => expect(onLoading).toHaveBeenLastCalledWith(true));
    const inFlightCalls = onLoading.mock.calls.length;
    rerender({ model: 'gfs_seamless' });
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
    // The aborted request reported nothing: the newer one is still in flight.
    expect(onLoading).toHaveBeenCalledTimes(inFlightCalls);

    second.resolve([point(48)]);
    await waitFor(() => expect(onLoading).toHaveBeenLastCalledWith(false));
    expect(onLoading.mock.calls).toHaveLength(inFlightCalls + 1);
  });

  it('reports a failed request as finished, so an export is not held for the deadline', async () => {
    vi.mocked(api.fetchWindGrid).mockRejectedValue(new Error('network down'));
    const { map } = fakeMap();
    const onLoading = vi.fn();

    renderHook(() => useWindGrid(map, 'best_match', true, null, undefined, undefined, onLoading));

    await waitFor(() => expect(onLoading).toHaveBeenLastCalledWith(false));
    expect(onLoading).toHaveBeenCalledWith(true);
  });
});

describe('useWindGrid shared fetch (SCRUM-92, SCRUM-122)', () => {
  it('requests each view once and only refetches when the view changes', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    const { result } = renderHook(() => useWindGrid(map, 'best_match', true));

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(api.fetchWindGrid).toHaveBeenCalledWith(
      {
        min_lat: 47,
        max_lat: 49,
        min_lon: -123,
        max_lon: -121,
        cols: 10,
        rows: 8,
        model: 'best_match',
        time: null,
      },
      { signal: expect.any(AbortSignal), refresh: false },
    );

    // Same bounds: the view did not change, so no second request.
    fire('moveend');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);

    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('moveend');
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
  });

  it('sends refresh once per click, not on the next pan (SCRUM-113)', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    const { rerender } = renderHook(
      ({ seq }: { seq: number }) => useWindGrid(map, 'best_match', true, null, undefined, undefined, undefined, seq),
      { initialProps: { seq: 0 } },
    );
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    rerender({ seq: 1 });
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.fetchWindGrid).mock.calls[1][1]).toMatchObject({ refresh: true });

    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('moveend');
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(3));
    expect(vi.mocked(api.fetchWindGrid).mock.calls[2][1]).toMatchObject({ refresh: false });
  });

  it('fetches nothing and clears the points while no layer needs the grid', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map } = fakeMap();
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useWindGrid(map, 'best_match', enabled),
      { initialProps: { enabled: true } },
    );
    await waitFor(() => expect(result.current).toHaveLength(1));

    rerender({ enabled: false });
    await waitFor(() => expect(result.current).toEqual([]));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);
  });

  it('does not fetch at all when it starts disabled', async () => {
    const { map } = fakeMap();
    const { result } = renderHook(() => useWindGrid(map, 'best_match', false));
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });

  it('passes an AbortSignal and aborts it on unmount', async () => {
    vi.mocked(api.fetchWindGrid).mockReturnValue(new Promise(() => {}));
    const { map } = fakeMap();
    const { unmount } = renderHook(() => useWindGrid(map, 'best_match', true));

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
    const signal = vi.mocked(api.fetchWindGrid).mock.calls[0][1]?.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal!.aborted).toBe(false);

    unmount();
    expect(signal!.aborted).toBe(true);
  });

  it('ignores a stale response that arrives after a newer request', async () => {
    const first = deferred<GridWindPoint[]>();
    const second = deferred<GridWindPoint[]>();
    vi.mocked(api.fetchWindGrid).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { map } = fakeMap();
    const { result, rerender } = renderHook(
      ({ model }: { model: string }) => useWindGrid(map, model, true),
      { initialProps: { model: 'best_match' } },
    );
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    rerender({ model: 'gfs_seamless' });
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.fetchWindGrid).mock.calls[0][1]?.signal?.aborted).toBe(true);

    second.resolve([point(48)]);
    await waitFor(() => expect(result.current.map((p) => p.latitude)).toEqual([48]));

    first.resolve([point(47.5)]);
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.map((p) => p.latitude)).toEqual([48]);
  });

  it('requests the selected forecast hour and refetches when it changes (SCRUM-115)', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map } = fakeMap();
    const { rerender } = renderHook(
      ({ time }: { time: string | null }) => useWindGrid(map, 'best_match', true, time),
      { initialProps: { time: null as string | null } },
    );

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.fetchWindGrid).mock.calls[0][0]).toMatchObject({ time: null });

    rerender({ time: '2026-11-25T12:00:00Z' });
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.fetchWindGrid).mock.calls[1][0]).toMatchObject({ time: '2026-11-25T12:00:00Z' });

    // Same hour again: no new request.
    rerender({ time: '2026-11-25T12:00:00Z' });
    await new Promise((r) => setTimeout(r, 0));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(2);
  });

  it('reports a quota-exhausted grid failure instead of logging it (SCRUM-170)', async () => {
    vi.mocked(api.parseQuotaExhausted).mockReturnValue({ resetAt: '2026-11-24T00:00:29+00:00' });
    vi.mocked(api.fetchWindGrid).mockRejectedValueOnce(new Error('limit reached'));
    const onQuotaExhausted = vi.fn();
    const { map } = fakeMap();

    renderHook(() => useWindGrid(map, 'best_match', true, null, undefined, onQuotaExhausted));

    await waitFor(() => expect(onQuotaExhausted).toHaveBeenCalledWith('2026-11-24T00:00:29+00:00'));
    expect(console.error).not.toHaveBeenCalled();
    // The quota path returns before the retry: a spent budget is not a transient failure.
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);
  });

  it("reports this app's own rate limit instead of retrying it (SCRUM-351)", async () => {
    vi.mocked(api.parseRateLimited).mockReturnValue({ retryAfterSeconds: 12 });
    vi.mocked(api.fetchWindGrid).mockRejectedValueOnce(new Error('Too many requests'));
    const onRateLimited = vi.fn();
    const { map } = fakeMap();

    renderHook(() =>
      useWindGrid(map, 'best_match', true, null, undefined, undefined, undefined, 0, undefined, onRateLimited),
    );

    await waitFor(() => expect(onRateLimited).toHaveBeenCalledWith(12));
    // A throttle is not a transient failure: it is not retried, and nothing is logged as broken.
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('does not refetch for the pan Leaflet makes to fit an edge pop-up (SCRUM-251)', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    renderHook(() => useWindGrid(map, 'best_match', true));
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    // A barb clicked near the edge: Leaflet pans just enough for its pop-up, then fires moveend.
    setBounds({ south: 46.98, north: 48.98, west: -123.01, east: -121.01 });
    fire('autopanstart');
    fire('moveend');
    await new Promise((r) => setTimeout(r, 0));

    // Skipping this refresh keeps the markers (and their open pop-up) in place.
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(1);

    // The next real pan still refreshes the grid.
    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('moveend');
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
  });

  it('does not let an auto-pan that never moved suppress a later user pan (SCRUM-251)', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    renderHook(() => useWindGrid(map, 'best_match', true));
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    fire('autopanstart');
    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('dragstart');
    fire('moveend');

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2));
  });

  it('retries a failed settle request once and keeps the points it gets (SCRUM-196)', async () => {
    vi.mocked(api.fetchWindGrid)
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce([point(48)]);

    const { map } = fakeMap();
    const { result } = renderHook(() => useWindGrid(map, 'best_match', true));

    await waitFor(() => expect(result.current.map((p) => p.latitude)).toEqual([48]), { timeout: 4000 });
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(2);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('clears the stale barbs and reports a second failure (SCRUM-196)', async () => {
    vi.mocked(api.fetchWindGrid)
      .mockResolvedValueOnce([point(48)]) // a good first view, so there is something stale to clear
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce(new Error('network down'));
    const onError = vi.fn();
    const { map, fire, setBounds } = fakeMap();
    const { result } = renderHook(() =>
      useWindGrid(map, 'best_match', true, null, undefined, undefined, undefined, 0, onError),
    );
    await waitFor(() => expect(result.current).toHaveLength(1));

    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('moveend');

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(result.current).toEqual([]); // no barbs from the earlier view left behind
    expect(console.error).toHaveBeenCalled();
  });
});

describe('useWindGrid adaptive density (SCRUM-196)', () => {
  it('costs one request for a pan shorter than the preview delay', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    renderHook(() => useWindGrid(map, 'best_match', true));
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    // A flick: over before PREVIEW_DELAY_MS, so only the debounced settle request runs.
    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('movestart');
    fire('moveend');

    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2), { timeout: 2000 });
    // Both at the fine 80 px grid: no coarse 5 x 4 request was made.
    expect(vi.mocked(api.fetchWindGrid).mock.calls.map(([req]) => [req.cols, req.rows])).toEqual([
      [10, 8],
      [10, 8],
    ]);
  });

  it('draws one coarse grid mid-gesture and the fine grid after it settles', async () => {
    const preview = deferred<GridWindPoint[]>();
    const settle = deferred<GridWindPoint[]>();
    vi.mocked(api.fetchWindGrid)
      .mockResolvedValueOnce([point(48)]) // the first view
      .mockReturnValueOnce(preview.promise) // coarse, while the gesture goes on
      .mockReturnValueOnce(settle.promise); // fine, after moveend

    const { map, fire, setBounds } = fakeMap();
    const { result } = renderHook(() => useWindGrid(map, 'best_match', true));
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('movestart');
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(vi.mocked(api.fetchWindGrid).mock.calls[1][0]).toMatchObject({ cols: 5, rows: 4 });

    fire('moveend');
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(3), { timeout: 2000 });
    expect(vi.mocked(api.fetchWindGrid).mock.calls[2][0]).toMatchObject({ cols: 10, rows: 8 });

    settle.resolve([point(49)]);
    await waitFor(() => expect(result.current.map((p) => p.latitude)).toEqual([49]));

    // The slow preview must not put its coarse points back over the fine ones.
    preview.resolve([point(50)]);
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current.map((p) => p.latitude)).toEqual([49]);
  });

  it('previews once per gesture, not once per move', async () => {
    vi.mocked(api.fetchWindGrid).mockResolvedValue([point(48)]);
    const { map, fire, setBounds } = fakeMap();
    renderHook(() => useWindGrid(map, 'best_match', true));
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(1));

    setBounds({ south: 46, north: 50, west: -124, east: -120 });
    fire('movestart');
    fire('movestart'); // Leaflet fires it again as the drag keeps going
    await waitFor(() => expect(api.fetchWindGrid).toHaveBeenCalledTimes(2), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 400));
    expect(api.fetchWindGrid).toHaveBeenCalledTimes(2);
  });
});
