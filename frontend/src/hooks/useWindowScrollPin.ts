import { useEffect, useRef } from 'react';

/** How long the window keeps being reset after the dialog closes, in milliseconds. */
export const SETTLE_MS = 1000;

/** Put the document back at the top when the browser moved it. */
function pinOnce(): void {
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
}

/**
 * Keeps the document at the top while a dialog with text fields is open, and for a settle second
 * after it closes (SCRUM-404).
 *
 * iOS scrolls the web view itself to reveal a focused field, which `overflow: hidden` and a fixed
 * body do not prevent: SCRUM-403's report showed `scroll=321` with the feedback form open, and the
 * same 321 arrived both as the page scroll and as the visual viewport's offset, so the shell was
 * pushed down by the distance the page had moved. Resetting once at close raced with the browser
 * restoring an offset as the keyboard closed, so the pin listens while the dialog is open and for a
 * moment after it goes; `onSettled` then runs once the layout has stopped moving, which is when its
 * numbers are worth recording for the next report.
 */
export function useWindowScrollPin(active: boolean, onSettled?: () => void, settleMs: number = SETTLE_MS): void {
  const settled = useRef(onSettled);
  settled.current = onSettled;
  // A page that never opened the dialog has nothing to settle: at app start the window is at the
  // top already, and recording that as "the layout after the dialog closed" would be a lie.
  const wasActive = useRef(false);

  useEffect(() => {
    if (active) {
      wasActive.current = true;
      pinOnce();
      window.addEventListener('scroll', pinOnce, { passive: true });
      return () => window.removeEventListener('scroll', pinOnce);
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    pinOnce();
    const until = Date.now() + settleMs;
    let timer: number | undefined;
    const tick = () => {
      pinOnce();
      if (Date.now() < until) {
        timer = window.setTimeout(tick, 100);
        return;
      }
      window.removeEventListener('scroll', pinOnce);
      settled.current?.();
    };
    tick();
    window.addEventListener('scroll', pinOnce, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', pinOnce);
    };
  }, [active, settleMs]);
}
