/**
 * The client details the app can report about itself (SCRUM-179, SCRUM-319): the feedback ticket
 * sends them, and the version badge copies the same block so a report can be pasted whole.
 */
import { APP_VERSION } from '../version';

export interface ClientInfo {
  app_version: string;
  /** The map zoom the report was made at, when a map is on screen (SCRUM-320). */
  map_zoom: number | null;
  timezone: string;
  user_agent: string;
  /** The layout numbers behind a misplaced app shell (SCRUM-399). */
  viewport: string;
}

/** Feedback truncates the agent to 200 characters; the version copy keeps the same limit. */
export const MAX_USER_AGENT_LENGTH = 200;

export function clientInfo(): ClientInfo {
  return {
    app_version: APP_VERSION,
    map_zoom: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    user_agent: navigator.userAgent.slice(0, MAX_USER_AGENT_LENGTH),
    viewport: viewportReport(),
  };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A visual viewport transition, as the report names it (SCRUM-399). */
export type ViewportEvent = 'resize' | 'scroll' | 'window-resize' | 'orientationchange' | 'pageshow';

/** What the visual viewport did since load: counters plus the numbers of the last event. */
const viewportEvents = { resize: 0, scroll: 0, windowResize: 0, pageshow: 0 };
let lastViewportEvent: string | null = null;
let pageError: string | null = null;
let pageRestored = false;
let closedLayout: string | null = null;
/** Where the last close is kept, so a reload does not lose it (SCRUM-407). */
const CLOSED_KEY = 'windmap:closed-layout';

/**
 * Count one viewport transition with the numbers it carried (SCRUM-399).
 *
 * A device whose shell is misplaced either reported a bad pair of numbers or reported nothing at
 * all — a listener that never fired cannot fix the layout, however good the CSS is. The report
 * therefore carries the counters and the last event, which say which of the two happened.
 */
export function recordViewportEvent(kind: ViewportEvent, viewport: VisualViewport | null = window.visualViewport): void {
  if (kind === 'resize') viewportEvents.resize += 1;
  else if (kind === 'scroll') viewportEvents.scroll += 1;
  else if (kind === 'pageshow') viewportEvents.pageshow += 1;
  else viewportEvents.windowResize += 1;
  const active = document.activeElement?.tagName.toLowerCase() ?? 'none';
  lastViewportEvent = viewport
    ? `${kind}:${round(viewport.offsetTop)},${round(viewport.height)}:${active}`
    : `${kind}:none:${active}`;
}

/** Remember the last uncaught error, so a report can show whether the app broke (SCRUM-399). */
export function notePageError(message: string): void {
  pageError = (message || 'unknown').slice(0, 80);
}

/** Remember whether this page came back from the back/forward cache (SCRUM-399). */
export function notePageRestore(persisted: boolean): void {
  pageRestored = persisted;
}

/**
 * A box's top, height and bottom edge in layout pixels, as `top,height,bottom`, or `-` when it is
 * not on screen (SCRUM-540): the bottom is what says whether the box runs past the window, which a
 * top and a height alone leave the reader to work out.
 */
function box(selector: string): string {
  const element = document.querySelector(selector);
  if (!element) return '-';
  const rect = element.getBoundingClientRect();
  return `${round(rect.top)},${round(rect.height)},${round(rect.top + rect.height)}`;
}

/** What the browser makes of `100dvh` right now, measured rather than assumed. */
function measuredDvh(): string {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return `${round(height)}`;
}

/** True when the app is running as an installed web app rather than in a browser tab. */
function isStandalone(): boolean {
  const apple = navigator as Navigator & { standalone?: boolean };
  // jsdom (and an old browser) may have no matchMedia at all.
  const installed = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return installed || apple.standalone === true;
}

/** Every layout number the report carries, in the order it is read. */
function snapshot(): string[] {
  const viewport = window.visualViewport;
  const shell = document.querySelector('.app-shell');
  const rect = shell ? shell.getBoundingClientRect() : null;
  const shellStyle = shell ? getComputedStyle(shell) : null;
  const root = getComputedStyle(document.documentElement);
  const doc = document.documentElement;
  const custom = (name: string) => root.getPropertyValue(name).trim() || '-';
  const stylesheet = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]');
  const orientation = window.screen.orientation;
  const parts = [
    viewport
      ? `visual=${round(viewport.offsetTop)},${round(viewport.height)},${round(viewport.scale)},${round(viewport.pageTop)}`
      : 'visual=none',
    `win=${window.innerWidth}x${window.innerHeight}/${round(window.outerHeight)}`,
    // Spelled out next to the shell rather than left inside `win=` (SCRUM-540): a shell taller than
    // the window is the question, and the scale says whether the page is still zoomed — SCRUM-532's
    // 110 per cent outlived the dialog and no number in the line named it directly.
    `inner=${round(window.innerHeight)} scale=${viewport ? round(viewport.scale) : '-'}`,
    `scroll=${round(window.scrollY)},${round(window.scrollX)}`,
    `doc=${doc.clientWidth}x${doc.clientHeight},${round(doc.scrollTop)},${round(document.body.scrollTop)}`,
    `vars=${custom('--vv-top')},${custom('--vv-height')}`,
    `shell=${rect ? `${round(rect.top)},${round(rect.height)},${round(rect.top + rect.height)}` : 'none'},${shellStyle?.position ?? '-'}/${shellStyle?.top ?? '-'}`,
    `body=${document.body.style.position || 'auto'}/${document.body.style.top || '-'}`,
    `boxes=h:${box('header')} m:${box('main')} s:${box('[data-testid="forecast-time-selector"]')}`,
    `events=${viewportEvents.resize},${viewportEvents.scroll},${viewportEvents.windowResize},${viewportEvents.pageshow}`,
    `last=${lastViewportEvent ?? '-'}`,
    `dvh=${measuredDvh()}`,
    `screen=${screen.width}x${screen.height}/${screen.availHeight},${orientation?.type ?? '-'},${round(orientation?.angle ?? 0)},${isStandalone()}`,
    `css=${stylesheet?.href.split('/').pop() ?? '-'}`,
    `err=${pageError ?? '-'}`,
    `restored=${pageRestored}`,
    `dpr=${round(window.devicePixelRatio)}`,
  ];
  return parts;
}

/**
 * The layout numbers a misplaced app shell leaves behind (SCRUM-399, SCRUM-404).
 *
 * The iPad kept the navbar off screen in 0.14.12 and again in 0.14.13, and a screenshot cannot say
 * which number lied: the visual viewport's offset or height, a displacement outside the shell's CSS,
 * or a hook that never ran. The feedback ticket therefore carries all of it, in one bounded line:
 * the visual viewport, the window against the browser's own outer height, the document's scroll,
 * the shell's box and computed position, the navbar/main/selector boxes, the viewport event
 * counters and their last event, a measured `100dvh`, the screen and display mode, the stylesheet
 * in use, and the last uncaught error. The line is written while the form is open, so it also
 * carries `closed=` — the same handful of numbers as the dialog last went away (SCRUM-404).
 * Nothing here is typed by the user; it is its own field.
 */
function storedClosedLayout(): string | null {
  try {
    return window.sessionStorage.getItem(CLOSED_KEY);
  } catch {
    return null;
  }
}

export function viewportReport(): string {
  return `${snapshot().join(' ')} closed=${closedLayout ?? storedClosedLayout() ?? '-'}`;
}

/**
 * Record the layout as the feedback dialog closes (SCRUM-404).
 *
 * The line above is written while the form is still open, so it describes the keyboard-up state;
 * the screenshot on the ticket shows the state after Done, which no number described. Six values
 * say whether the close path put the window back: the visible box, the window's inner height, the
 * scroll, the published variables, the shell and the navbar/main/selector boxes — each box with its
 * bottom edge since SCRUM-540, so a shell taller than the window shows in the line itself. The pin
 * records this once the layout stops
 * moving, and again as the dialog closes, so a report filed straight afterwards still carries it.
 * It is kept in sessionStorage as well (SCRUM-407): when the navbar goes missing the feedback
 * button goes with it, so the only way to report that state is after the page is reloaded.
 */
export function noteDialogClosed(): void {
  const parts = snapshot();
  const pick = (name: string) => parts.find((part) => part.startsWith(`${name}=`)) ?? `${name}=-`;
  closedLayout = ['visual', 'inner', 'scroll', 'vars', 'shell', 'boxes'].map(pick).join(' ');
  try {
    window.sessionStorage.setItem(CLOSED_KEY, closedLayout);
  } catch {
    // Private mode or a full quota: the in-memory copy still covers the same page view.
  }
}

/** Forget the recorded close, so a test starts where a page that never opened a dialog is. */
export function resetDialogClosed(): void {
  closedLayout = null;
  try {
    window.sessionStorage.removeItem(CLOSED_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/** The copyable block: app version, user timezone and the browser's user agent. */
export function buildVersionReport(info: ClientInfo = clientInfo()): string {
  return [
    `Wind Map v${info.app_version}`,
    `Map zoom: ${info.map_zoom ?? 'unknown'}`,
    `Timezone: ${info.timezone || 'unknown'}`,
    `Browser: ${info.user_agent || 'unknown'}`,
  ].join('\n');
}

/** Copy `text`, answering whether the browser accepted it; no exception escapes. */
export async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
