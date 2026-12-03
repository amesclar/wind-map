import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWindowScrollPin } from './useWindowScrollPin';

function Probe({ active, onSettled }: { active: boolean; onSettled?: () => void }) {
  useWindowScrollPin(active, onSettled, 200);
  return null;
}

/** Only the pan matters here; jsdom has no visual viewport of its own. */
class FakeViewport extends EventTarget {
  offsetTop = 0;
}

const scrollTo = vi.fn();
let scrollY = 0;
const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');

function install(viewport: unknown): void {
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
}

describe('useWindowScrollPin (SCRUM-404, SCRUM-407)', () => {
  beforeEach(() => {
    scrollTo.mockReset();
    scrollY = 0;
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo);
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
    vi.spyOn(window, 'scrollX', 'get').mockImplementation(() => 0);
    install(new FakeViewport());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else delete (window as unknown as { visualViewport?: unknown }).visualViewport;
  });

  it('leaves the scroll iOS needs to keep a field in view alone', () => {
    // SCRUM-406: window height 1002, scroll 61, offsetTop 60.5. Resetting here fought the browser
    // for the whole dialog session (257 scroll events); the shell compensates instead.
    const viewport = window.visualViewport as unknown as FakeViewport;
    viewport.offsetTop = 61;
    scrollY = 61;
    render(<Probe active />);
    expect(scrollTo).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('clears a leftover scroll once the keyboard pan is gone', () => {
    // With no pan the scroll is residue, not something iPadOS is using: this is the state that
    // outlived Done and hid the navbar.
    const viewport = window.visualViewport as unknown as FakeViewport;
    viewport.offsetTop = 61;
    scrollY = 61;
    render(<Probe active />);
    expect(scrollTo).not.toHaveBeenCalled();

    viewport.offsetTop = 0;
    scrollY = 61;
    viewport.dispatchEvent(new Event('resize'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('clears a leftover pan once the dialog has closed, even while it is still reported (SCRUM-540)', () => {
    // The Done path left the navbar above the page: after the close iPadOS still reported a pan of
    // 168 px with no keyboard to explain it, the shell followed it, and the page carried on below
    // the app. With the dialog closed there is no field left for iPadOS to keep in view.
    vi.useFakeTimers();
    const viewport = window.visualViewport as unknown as FakeViewport;
    const settled = vi.fn();
    const { rerender } = render(<Probe active onSettled={settled} />);
    viewport.offsetTop = 168;
    scrollY = 168;
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).not.toHaveBeenCalled();

    rerender(<Probe active={false} onSettled={settled} />);

    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockReset();
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    vi.advanceTimersByTime(400);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('puts a page that arrives scrolled back at the top', () => {
    scrollY = 321;
    render(<Probe active />);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('leaves a window that is already at the top alone', () => {
    render(<Probe active />);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('keeps following for a settle moment after the dialog closes, then reports the layout', () => {
    vi.useFakeTimers();
    const viewport = window.visualViewport as unknown as FakeViewport;
    const settled = vi.fn();
    const { rerender } = render(<Probe active onSettled={settled} />);
    scrollY = 321;
    scrollTo.mockReset();

    rerender(<Probe active={false} onSettled={settled} />);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    scrollTo.mockReset();
    window.dispatchEvent(new Event('scroll'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(settled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(settled).toHaveBeenCalledTimes(1);

    // Settled: the app stops fighting the browser and lets the page alone.
    scrollTo.mockReset();
    viewport.dispatchEvent(new Event('resize'));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('records nothing for a page that never opened the dialog', () => {
    vi.useFakeTimers();
    const settled = vi.fn();
    render(<Probe active={false} onSettled={settled} />);

    vi.advanceTimersByTime(400);
    expect(settled).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
