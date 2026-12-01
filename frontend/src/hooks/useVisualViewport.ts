import { useEffect } from 'react';
import { notePageError, notePageRestore, recordViewportEvent } from '../utils/clientInfo';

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
    const viewport = window.visualViewport ?? null;
    const root = document.documentElement;
    const clear = () => {
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--vv-height');
    };
    const apply = () => {
      if (!viewport || viewport.offsetTop < 0 || viewport.height <= 0) {
        clear();
        return;
      }
      // On an iPad the offset can arrive as the page scroll itself (SCRUM-404): SCRUM-403's report
      // had offsetTop 321, pageTop 321 and scrollY 321, where the spec says pageTop = scrollY +
      // offsetTop. Applying that number moved the shell down by exactly the distance the document
      // had scrolled, so it is counted once: the offset past the top of the page, never below it.
      const offset = Math.max(0, viewport.offsetTop - window.scrollY);
      root.style.setProperty('--vv-top', `${offset}px`);
      root.style.setProperty('--vv-height', `${viewport.height}px`);
    };
    // `resize` changes the visible height (keyboard, browser bars); `scroll` moves the window.
    const onResize = () => {
      recordViewportEvent('resize', viewport);
      apply();
    };
    const onScroll = () => {
      recordViewportEvent('scroll', viewport);
      apply();
    };
    // A toolbar animation or an orientation change does not always reach the visual viewport's
    // own events, so the shell would keep the previous window's box (SCRUM-396).
    const onWindowResize = () => {
      recordViewportEvent('window-resize', viewport);
      apply();
    };
    const onOrientation = () => {
      recordViewportEvent('orientationchange', viewport);
      apply();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      notePageRestore(Boolean(event.persisted));
      recordViewportEvent('pageshow', viewport);
      apply();
    };
    // Whatever happens to the layout, a report should be able to say whether the app threw
    // (SCRUM-399): an exception here would leave every listener above unregistered.
    const onError = (event: ErrorEvent) => notePageError(event.message);
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason: unknown = event.reason;
      notePageError(
        reason instanceof Error ? `${reason.name}: ${reason.message}` : typeof reason === 'string' ? reason : 'unhandled rejection',
      );
    };

    apply();
    viewport?.addEventListener('resize', onResize);
    viewport?.addEventListener('scroll', onScroll);
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', onOrientation);
    window.addEventListener('pageshow', onPageShow as EventListener);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      viewport?.removeEventListener('resize', onResize);
      viewport?.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('pageshow', onPageShow as EventListener);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      clear();
    };
  }, []);
}
