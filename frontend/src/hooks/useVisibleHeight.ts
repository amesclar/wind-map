import { useEffect, useState } from 'react';

/**
 * A visible window shorter than this is the keyboard's doing, not the device's (SCRUM-533).
 *
 * A landscape iPad leaves roughly 300–400 px above the keyboard, while the shortest phone in portrait
 * still leaves more than 600 px with the keyboard up. The feedback panel tightens its chrome below
 * this height so a field keeps the room it needs.
 */
export const COMPACT_HEIGHT_PX = 480;

/**
 * Under this height two columns alone are not enough (SCRUM-539): the title row has to go as well.
 *
 * The report's landscape iPad left 203 px above the keyboard, and with the title row and two
 * full-width fields the comments box sat below the fold, with no empty panel left to drag.
 */
export const TIGHT_WINDOW_PX = 320;

/**
 * The height of the visible window, or `null` where the browser reports no visual viewport.
 *
 * `visualViewport.height` is what the keyboard leaves on screen; the layout viewport keeps its full
 * height, so a media query cannot see the keyboard and the panel has to size itself from this
 * number. `null` leaves the `100dvh` fallback in charge (SCRUM-533).
 */
export function useVisibleHeight(): number | null {
  const [height, setHeight] = useState<number | null>(() => window.visualViewport?.height ?? null);

  useEffect(() => {
    const viewport = window.visualViewport ?? null;
    const read = () => setHeight(viewport && viewport.height > 0 ? viewport.height : null);
    read();
    // `resize` covers the keyboard and the browser bars; `scroll` and the window events cover a
    // toolbar animation or an orientation change that never reaches this viewport (SCRUM-396).
    viewport?.addEventListener('resize', read);
    viewport?.addEventListener('scroll', read);
    window.addEventListener('resize', read);
    window.addEventListener('orientationchange', read);
    return () => {
      viewport?.removeEventListener('resize', read);
      viewport?.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
      window.removeEventListener('orientationchange', read);
    };
  }, []);

  return height;
}
