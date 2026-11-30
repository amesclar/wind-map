import { useEffect } from 'react';

/**
 * Pins the app to the visible area of the screen (SCRUM-393).
 *
 * iOS scrolls two things: the document, and — when a field takes focus — the visual viewport
 * inside the layout viewport. `position: fixed` is resolved against the layout viewport, so a
 * fixed shell keeps its top where the layout viewport starts, above the visible area, whenever the
 * visual viewport is left scrolled after the keyboard closes. The navbar then sits out of sight
 * even though nothing scrolled. Publishing the visual viewport's offset and height as custom
 * properties lets the shell follow the visible area instead, whatever the layout viewport does.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    // Browsers without a visual viewport (and jsdom) keep the CSS fallback: 100dvh from the top.
    if (!viewport) return;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
      root.style.setProperty('--vv-height', `${viewport.height}px`);
    };
    apply();
    // `resize` changes the visible height (keyboard, browser bars); `scroll` moves the window.
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-height');
    };
  }, []);
}
