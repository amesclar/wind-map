import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useVisualViewport } from './useVisualViewport';
import { viewportReport } from '../utils/clientInfo';

function Probe() {
  useVisualViewport();
  return null;
}

/** jsdom has no visual viewport; this one only has to fire events and carry the two numbers. */
class FakeVisualViewport extends EventTarget {
  height = 700;
  offsetTop = 0;
}

const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');

function install(viewport: unknown): void {
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
}

function rootStyle(): CSSStyleDeclaration {
  return document.documentElement.style;
}

describe('useVisualViewport (SCRUM-393)', () => {
  afterEach(() => {
    // Leave jsdom as it was, so the other suites still see no visual viewport.
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else delete (window as unknown as { visualViewport?: unknown }).visualViewport;
    document.documentElement.removeAttribute('style');
    vi.restoreAllMocks();
  });

  it('publishes the visible window and follows it while the keyboard and bars move', () => {
    // A fixed shell is anchored to the layout viewport, which iOS leaves scrolled past the visible
    // area once the feedback keyboard closes; the shell reads these two values instead.
    install(new FakeVisualViewport());
    const viewport = window.visualViewport as unknown as FakeVisualViewport;

    render(<Probe />);
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('0px');
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('700px');

    // The keyboard opens: the visible area shrinks.
    viewport.height = 460;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('460px');

    // iOS scrolls the visible window down to reveal a field: the shell must follow it.
    viewport.offsetTop = 54;
    viewport.dispatchEvent(new Event('scroll'));
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('54px');
  });

  it('publishes the pan even when it equals the page scroll (SCRUM-407)', () => {
    // iPadOS shrinks the layout viewport for the keyboard and scrolls the page by exactly that
    // height to keep the focused field on screen, then reports the same number as the offset:
    // SCRUM-406 had window 1002, scroll 61 and offsetTop 60.5, and SCRUM-403 741, 321 and 321.
    // Fixed content is displaced by it, so the shell is placed at it. SCRUM-404 subtracted
    // scrollY here, published 0, and left the navbar 61 px above the visible window.
    const viewport = new FakeVisualViewport();
    install(viewport);
    // The page iPadOS shrank the layout viewport out of: 1062 px, of which the keyboard left 741.
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(1062);
    render(<Probe />);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(61);

    viewport.offsetTop = 60.5;
    viewport.height = 651;
    viewport.dispatchEvent(new Event('scroll'));
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('60.5px');
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('651px');

    // The keyboard closes: the pan goes and the shell returns to the top of the page.
    viewport.offsetTop = 0;
    viewport.height = 1062;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('0px');
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('1062px');
  });

  it('never publishes a window taller than the page it sits on (SCRUM-540)', () => {
    // Chrome on the iPad reported visualViewport.height 983 on an 834 px screen, with 100dvh at
    // 702: the shell, sized from it, ran 281 px past the page, so the forecast bar sat below the
    // page and the page carried on past the shell. The page's own box is the most it can honour.
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(702);
    install(new FakeVisualViewport());
    render(<Probe />);
    const viewport = window.visualViewport as unknown as FakeVisualViewport;

    viewport.height = 983;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('702px');

    // The keyboard leaves less than the page: that window is the visible one, and it follows it.
    viewport.height = 203;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('203px');
  });

  it('falls back to the layout viewport when the reported window starts above it (SCRUM-396)', () => {
    // The iPad left offsetTop at -56 after the feedback keyboard closed: the shell was placed
    // above the page, hiding the navbar and stopping short of the bottom. Those values are not a
    // usable position, so the CSS fallback (top 0, 100dvh) takes over until the window is sane.
    const viewport = new FakeVisualViewport();
    install(viewport);
    render(<Probe />);

    viewport.offsetTop = -56;
    viewport.height = 941;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('');
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('');

    // A usable window again (a real keyboard pan, for instance): both values come back.
    viewport.offsetTop = 54;
    viewport.height = 700;
    viewport.dispatchEvent(new Event('scroll'));
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('54px');
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('700px');
  });

  it('reapplies the window when the browser resizes or restores the page', () => {
    // A toolbar animation or a bfcache restore does not always reach the visual viewport's own
    // events, which left the shell sized for the previous window (SCRUM-396).
    const viewport = new FakeVisualViewport();
    install(viewport);
    render(<Probe />);

    viewport.height = 512;
    window.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('512px');

    viewport.height = 601;
    window.dispatchEvent(new Event('pageshow'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('601px');
  });

  it('notes an uncaught error for the next report (SCRUM-399)', () => {
    // An exception here would leave the listeners above unregistered, so a report that says none
    // happened is evidence the hook ran at all.
    install(new FakeVisualViewport());
    render(<Probe />);

    window.dispatchEvent(new ErrorEvent('error', { message: 'boom from the app' }));
    expect(viewportReport()).toContain('err=boom from the app');
  });

  it('records each event it follows, so a listener that never fired is visible', () => {
    install(new FakeVisualViewport());
    render(<Probe />);

    (window.visualViewport as unknown as FakeVisualViewport).dispatchEvent(new Event('resize'));
    expect(viewportReport()).toContain('last=resize:0,700:body');
  });

  it('stops following it once the app unmounts', () => {
    const viewport = new FakeVisualViewport();
    install(viewport);
    const { unmount } = render(<Probe />);

    unmount();
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('');
    expect(rootStyle().getPropertyValue('--vv-top')).toBe('');

    viewport.height = 900;
    viewport.dispatchEvent(new Event('resize'));
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('');
  });

  it('leaves the CSS fallback alone when the browser has no visual viewport', () => {
    install(undefined);
    render(<Probe />);
    expect(rootStyle().getPropertyValue('--vv-height')).toBe('');
  });
});
