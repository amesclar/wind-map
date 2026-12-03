import React from 'react';
import { useOnline } from '../hooks/useOnline';

/**
 * The browser says there is no connection (SCRUM-522): the forecasts on screen cannot be
 * refreshed, so the bar says they are the last data that loaded instead of letting the map look
 * current. It disappears as soon as the browser reports a connection again.
 */
export const OfflineNotice: React.FC = () => {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      data-testid="offline-notice"
      className="flex items-center justify-center gap-2 border-b border-dark-600 bg-dark-800/95 px-3 py-1 text-[11px] leading-snug text-amber-300"
    >
      Offline — showing the last data that loaded.
    </div>
  );
};
