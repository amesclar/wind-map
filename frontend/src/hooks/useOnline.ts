import { useEffect, useState } from 'react';

/**
 * Whether the browser reports a connection (SCRUM-522). `navigator.onLine` is only a hint - a
 * captive portal or a dead uplink still reports true - but false means every request will fail,
 * which is exactly when the map should say the data on screen is not current.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}
