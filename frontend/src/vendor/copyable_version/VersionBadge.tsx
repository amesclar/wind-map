import { useEffect, useRef, useState } from 'react';
import { buildVersionReport, clientInfo, copyText } from './report.ts';
import type { ExtraField } from './types.ts';

export interface VersionBadgeProps {
  /** The app's name, as the report's first line spells it. */
  appName: string;
  /** What the app reports: `X.Y.Z-hash` from the release rule's one file and the build's commit. */
  version: string;
  /** The app's own fields, e.g. `{ map_zoom: 11 }`, or nothing. */
  extra?: Record<string, ExtraField>;
  /** How long the confirmation stays on screen, in milliseconds. */
  confirmationMs?: number;
  /** Replaces the default Tailwind classes on the button. */
  className?: string;
  title?: string;
}

const BUTTON_CLASS =
  'text-[10px] font-normal px-1.5 py-0.2 rounded bg-sky-950 text-sky-400 border border-sky-800/40 transition hover:bg-sky-900 hover:text-sky-300';
const STATUS_CLASS =
  'absolute left-0 top-full z-50 mt-1 whitespace-nowrap rounded border border-dark-600 bg-dark-900/95 px-2 py-1 text-[10px] font-normal text-gray-200 shadow-lg';

/**
 * Shows `v<version>` and copies the whole report when clicked (wind-map SCRUM-319).
 *
 * The app supplies the version, so this never reads one itself: the release rule keeps one file as
 * the version of record, and the app composes `VERSION` with its commit hash before passing it in.
 */
export function VersionBadge({
  appName,
  version,
  extra = {},
  confirmationMs = 2500,
  className = BUTTON_CLASS,
  title = 'Copy version and browser details',
}: VersionBadgeProps) {
  const [status, setStatus] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (): Promise<void> => {
    const copied = await copyText(buildVersionReport(clientInfo(appName, version, extra)));
    if (timer.current) clearTimeout(timer.current);
    setStatus(copied ? `v${version} copied to clipboard` : 'Could not copy the version');
    timer.current = setTimeout(() => setStatus(null), confirmationMs);
  };

  return (
    <span className="relative">
      <button type="button" data-testid="app-version" title={title} onClick={copy} className={className}>
        v{version}
      </button>
      {status && (
        <span role="status" data-testid="version-copy-status" className={STATUS_CLASS}>
          {status}
        </span>
      )}
    </span>
  );
}
