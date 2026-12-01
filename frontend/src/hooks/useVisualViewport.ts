import { useEffect } from 'react';

/**
 * Pins the app to the visible area of the screen (SCRUM-393, SCRUM-396).
 *
 * iOS scrolls two things: the document, and — when a field takes focus — the visual viewport
 * inside the layout viewport. `position: fixed` is resolved against the layout viewport, so a
 * fixed shell keeps its top where the layout viewport starts, above the visible area, whenever the
 * visual viewport is left scrolled after the keyboard closes. The navbar then sits out of sight
 * even though nothing scrolled. Publishing the visual viewport's offset and height as custom
 * properties lets the shell follow the visible area instead, whatever the layout viewport does.
 *
 * The numbers are only trusted when they describe a window that starts at or below the layout
 * viewport's top. On an iPad, Chrome left a *negative* offset behind after the feedback keyboard
 * closed, and the shell was placed that far above the page: the navbar went off the top and the
 * app stopped short of the bottom (SCRUM-396). A negative offset cannot be a position for the
 * shell, so the hook withholds both values and the CSS fallback — 100dvh from the top — takes
 * over until the browser reports a usable window again.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    // Browsers without a visual viewport (and jsdom) keep the CSS fallback: 100dvh from the top.
    if (!viewport) return;
    const root = document.documentElement;
    const clear = () => {
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-height');
    };
    const apply = () => {
      if (viewport.offsetTop < 0 || viewport.height <= 0) {
        clear();
        return;
      }
      root.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
      root.style.setProperty('--vv-height', `${viewport.height}px`);
    };
    apply();
    // `resize` changes the visible height (keyboard, browser bars); `scroll` moves the window.
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    // A toolbar animation or an orientation change does not always reach the visual viewport's
    // own events, so the shell would keep the previous window's box (SCRUM-396).
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    window.addEventListener('pageshow', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      window.removeEventListener('pageshow', apply);
      clear();
    };
  }, []);
}
