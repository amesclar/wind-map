/**
 * What the badge copies and what a report carries beyond the form: the version with its commit hash
 * and the client details that make a report reproducible. An app supplies the version it displays
 * (the release rule's `X.Y.Z-<hash>`) and, if it has one, its own extra field.
 */

export interface ClientInfo {
  appVersion: string;
  timezone?: string;
  userAgent?: string;
  viewport?: string;
}

function guessTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** The client details, from the browser where it can be read and empty where it cannot. */
export function clientInfo(appVersion: string, extra: Partial<ClientInfo> = {}): ClientInfo {
  const viewport =
    extra.viewport ??
    (typeof window === 'undefined'
      ? ''
      : `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio ?? 1}`);
  return {
    appVersion: appVersion.trim(),
    timezone: extra.timezone ?? guessTimezone(),
    userAgent: extra.userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent),
    viewport,
  };
}

/** The text a version badge copies: `vX.Y.Z-hash`, then one `key: value` line per detail. */
export function versionReport(info: ClientInfo, extra: Record<string, string | number> = {}): string {
  const lines = [
    `v${info.appVersion}`,
    `Timezone: ${info.timezone || 'unknown'}`,
    `Viewport: ${info.viewport || 'unknown'}`,
    `User agent: ${info.userAgent || 'unknown'}`,
  ];
  for (const [key, value] of Object.entries(extra)) lines.push(`${key}: ${value}`);
  return lines.join('\n');
}

/** Copy `text`, answering false when the browser refused (no clipboard, or a denied permission). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
