import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useMapInstance } from './useMapInstance';
import { currentMap, resetLeafletMock } from '../test/leafletMock';

vi.mock('leaflet', () => import('../test/leafletMock'));

function Probe() {
  const { containerRef } = useMapInstance({ initialCenter: null });
  return <div ref={containerRef} data-testid="map-box" />;
}

interface FakeObserver {
  callback: ResizeObserverCallback;
  targets: Element[];
}

let observers: FakeObserver[] = [];
const original = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');

function installResizeObserver(): void {
  class Fake {
    private readonly record: FakeObserver;

    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, targets: [] };
      observers.push(this.record);
    }

    observe(target: Element): void {
      this.record.targets.push(target);
    }

    disconnect(): void {
      this.record.targets = [];
    }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: Fake });
}

describe('useMapInstance resizing (SCRUM-393)', () => {
  beforeEach(() => {
    resetLeafletMock();
    observers = [];
  });

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'ResizeObserver', original);
    else delete (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver;
  });

  it('tells Leaflet when the shell resizes the map box without a window resize', () => {
    // The shell follows the visual viewport, so the box changes size while the window does not:
    // Leaflet only listens to the window and would keep painting at the old size.
    installResizeObserver();
    const { getByTestId } = render(<Probe />);
    const map = currentMap();

    expect(observers).toHaveLength(1);
    expect(observers[0].targets).toEqual([getByTestId('map-box')]);

    act(() => observers[0].callback([], observers[0] as unknown as ResizeObserver));
    expect(map.invalidateSize).toHaveBeenCalled();
  });

  it('still creates the map where ResizeObserver is unavailable', () => {
    delete (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver;
    render(<Probe />);
    expect(currentMap()).toBeTruthy();
  });
});
