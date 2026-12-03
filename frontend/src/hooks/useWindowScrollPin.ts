import { useEffect, useRef } from 'react';

/** How long the window keeps being reset after the dialog closes, in milliseconds. */
export const SETTLE_MS = 1000;

/**
 * Put the document back at the top — but only when iPadOS is not holding a field in view.
 *
 * While the keyboard is up, iOS scrolls the page on purpose, by exactly the height it took out of
 * the layout viewport, so the focused field stays on screen (SCRUM-407: `scroll=321` with a window
 * of 741, `scroll=61` with a window of 1002). The visual viewport reports the same number as its
 * offset, and the shell compensates for it, so resetting the scroll then fights the browser for as
 * long as the dialog is open — 257 scroll events in one SCRUM-406 session. With no pan left the
 * scroll is a leftover, and that is worth clearing.
 *
 * Once the dialog has closed, no field is left for iPadOS to keep in view, so an offset at that
 * point is a leftover too, whatever it says (SCRUM-540). The Done path left 168 px of scroll
 * behind with the keyboard gone, and because the offset was still positive the guard skipped it: the
 * shell followed the pan, the navbar went above the page and the page carried on below the app.
 */
function pinOnce(closed: boolean): void {
  const viewport = window.visualViewport;
  const offset = viewport ? viewport.offsetTop : 0;
  if (!closed && offset > 0) return;
  if (window.scrollX !== 0 || window.scrollY !== 0 || offset > 0) window.scrollTo(0, 0);
}

/**
 * Keeps the document at the top around the feedback dialog (SCRUM-404, SCRUM-407).
 *
 * It listens while the dialog is open and for a settle second after it closes, because iOS puts an
 * offset back as the keyboard goes; `pinOnce` decides in each case whether the scroll is one to
 * clear or one the browser needs. `onSettled` runs once the layout has stopped moving, which is when
 * its numbers are worth recording for the next report.
 */
export function useWindowScrollPin(active: boolean, onSettled?: () => void, settleMs: number = SETTLE_MS): void {
  const settled = useRef(onSettled);
  settled.current = onSettled;
  // A page that never opened the dialog has nothing to settle: at app start the window is at the
  // top already, and recording that as "the layout after the dialog closed" would be a lie.
  const wasActive = useRef(false);

  useEffect(() => {
    const viewport = window.visualViewport ?? null;
    // The listeners the pin runs: while the dialog is open the keyboard's pan is left alone,
    // afterwards a leftover one is cleared too.
    const follow = (pin: () => void) => {
      pin();
      viewport?.addEventListener('resize', pin);
      viewport?.addEventListener('scroll', pin);
      window.addEventListener('scroll', pin, { passive: true });
      return () => {
        viewport?.removeEventListener('resize', pin);
        viewport?.removeEventListener('scroll', pin);
        window.removeEventListener('scroll', pin);
      };
    };

    if (active) {
      wasActive.current = true;
      return follow(() => pinOnce(false));
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    // The keyboard closing arrives as a visual viewport resize, which is the moment a leftover
    // scroll from the close can finally be cleared.
    const stop = follow(() => pinOnce(true));
    const until = Date.now() + settleMs;
    let timer: number | undefined;
    const tick = () => {
      pinOnce(true);
      if (Date.now() < until) {
        timer = window.setTimeout(tick, 100);
        return;
      }
      stop();
      settled.current?.();
    };
    tick();
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [active, settleMs]);
}
