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

/**
 * The layout numbers a misplaced app shell leaves behind (SCRUM-399).
 *
 * The iPad kept the navbar off screen in 0.14.12 and again in 0.14.13, and a screenshot cannot say
 * which number lied: the visual viewport's offset, its height, the document scroll, or the custom
 * properties the shell reads. The feedback ticket therefore carries them, in one bounded line, so
 * the next report explains itself instead of needing another guess.
 */
export function viewportReport(): string {
  const viewport = window.visualViewport;
  const shell = document.querySelector('.app-shell');
  const rect = shell ? shell.getBoundingClientRect() : null;
  const root = getComputedStyle(document.documentElement);
  const doc = document.documentElement;
  const custom = (name: string) => root.getPropertyValue(name).trim() || '-';
  const parts = [
    viewport
      ? `visual=${round(viewport.offsetTop)},${round(viewport.height)},${round(viewport.scale)},${round(viewport.pageTop)}`
      : 'visual=none',
    `window=${window.innerWidth}x${window.innerHeight}`,
    `scroll=${round(window.scrollY)},${round(window.scrollX)}`,
    `doc=${doc.clientWidth}x${doc.clientHeight},${round(doc.scrollTop)},${round(document.body.scrollTop)}`,
    `vars=${custom('--vv-top')},${custom('--vv-height')}`,
    `shell=${rect ? `${round(rect.top)},${round(rect.height)}` : 'none'}`,
    `dpr=${round(window.devicePixelRatio)}`,
  ];
  return parts.join(' ');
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
