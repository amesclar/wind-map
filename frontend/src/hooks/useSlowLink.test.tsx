import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { isSlowLink, useSlowLink } from './useSlowLink';

type Listener = () => void;

/** Replace `navigator.connection` with a stand-in for the Network Information API. */
function setConnection(connection: unknown): void {
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
}

/** A connection object that can both answer and notify, as the real one does. */
function fakeConnection(initial: { saveData?: boolean; effectiveType?: string }) {
  const listeners = new Set<Listener>();
  return {
    ...initial,
    addEventListener: (_type: 'change', listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: 'change', listener: Listener) => listeners.delete(listener),
    change(next: { saveData?: boolean; effectiveType?: string }) {
      Object.assign(this, next);
      listeners.forEach((listener) => listener());
    },
    listenerCount: () => listeners.size,
  };
}

afterEach(() => {
  delete (navigator as { connection?: unknown }).connection;
});

describe('isSlowLink (SCRUM-520)', () => {
  it('is true when Save-Data is on', () => {
    setConnection({ saveData: true, effectiveType: '4g' });
    expect(isSlowLink()).toBe(true);
  });

  it('is true on a 2G effective type', () => {
    setConnection({ effectiveType: '2g' });
    expect(isSlowLink()).toBe(true);
    setConnection({ effectiveType: 'slow-2g' });
    expect(isSlowLink()).toBe(true);
  });

  it('is false on a fast link or without the API', () => {
    setConnection({ effectiveType: '4g', saveData: false });
    expect(isSlowLink()).toBe(false);
    setConnection(undefined);
    expect(isSlowLink()).toBe(false);
  });
});

describe('useSlowLink (SCRUM-520)', () => {
  it('follows the connection changing', () => {
    const net = fakeConnection({ effectiveType: '4g' });
    setConnection(net);
    const { result } = renderHook(() => useSlowLink());
    expect(result.current).toBe(false);

    act(() => net.change({ saveData: true }));
    expect(result.current).toBe(true);

    act(() => net.change({ saveData: false, effectiveType: '3g' }));
    expect(result.current).toBe(false);
  });

  it('is false without the API, so nothing is guessed', () => {
    setConnection(undefined);
    const { result } = renderHook(() => useSlowLink());
    expect(result.current).toBe(false);
  });

  it('stops listening when the view goes away', () => {
    const net = fakeConnection({ effectiveType: '3g' });
    setConnection(net);
    const { unmount } = renderHook(() => useSlowLink());
    expect(net.listenerCount()).toBe(1);

    unmount();

    expect(net.listenerCount()).toBe(0);
  });
});
