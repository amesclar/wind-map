/**
 * The client details a bug report needs, and the block the badge copies (wind-map SCRUM-319,
 * SCRUM-320, ported here as a tool).
 *
 * The report is plain text on purpose: it is pasted into a ticket, so the reader sees one line per
 * fact and no formatting has to survive the paste.
 */
import type { ExtraField, VersionInfo } from './types.ts';

/** Feedback truncates the agent at 200 characters; the version copy keeps the same limit. */
export const MAX_USER_AGENT_LENGTH = 200;

/**
 * What this browser can say about itself, plus whatever the app adds (a map zoom, a selected model).
 */
export function clientInfo(
  appName: string,
  appVersion: string,
  extra: Record<string, ExtraField> = {},
): VersionInfo {
  return {
    app_name: appName,
    app_version: appVersion,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    user_agent: (globalThis.navigator?.userAgent ?? '').slice(0, MAX_USER_AGENT_LENGTH),
    extra,
  };
}

/** `map_zoom` reads as `Map zoom`: the first word capitalised, the rest as written. */
export function fieldLabel(key: string): string {
  const words = key.split('_').filter(Boolean);
  if (words.length === 0) return key;
  const [first, ...rest] = words;
  return [first[0].toUpperCase() + first.slice(1), ...rest].join(' ');
}

/**
 * The pastable block: the app and its version, then the app's own fields, then the timezone and the
 * browser. A missing value says `unknown` rather than leaving a line that looks truncated.
 */
export function buildVersionReport(info: VersionInfo): string {
  const extra = Object.entries(info.extra ?? {}).map(
    ([key, value]) => `${fieldLabel(key)}: ${value ?? 'unknown'}`,
  );
  return [
    `${info.app_name} v${info.app_version}`,
    ...extra,
    `Timezone: ${info.timezone || 'unknown'}`,
    `Browser: ${info.user_agent || 'unknown'}`,
  ].join('\n');
}

/** Copy `text`, answering whether the browser accepted it; no exception escapes. */
export async function copyText(text: string): Promise<boolean> {
  const clipboard = globalThis.navigator?.clipboard;
  if (!clipboard?.writeText) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
