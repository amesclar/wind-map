import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useOnline } from './useOnline';

function setOnline(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

/** Fire the browser's event, the way the platform does when the link changes. */
function report(event: 'online' | 'offline'): void {
  act(() => {
    window.dispatchEvent(new Event(event));
  });
}

afterEach(() => {
  setOnline(true);
});

describe('useOnline (SCRUM-522)', () => {
  it('is false while the browser reports no connection', () => {
    setOnline(false);
    const { result } = renderHook(() => useOnline());

    expect(result.current).toBe(false);
  });

  it('follows the link going away and coming back', () => {
    setOnline(true);
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(true);

    setOnline(false);
    report('offline');
    expect(result.current).toBe(false);

    setOnline(true);
    report('online');
    expect(result.current).toBe(true);
  });
});
