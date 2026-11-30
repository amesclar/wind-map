import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useVisualViewport } from './useVisualViewport';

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
