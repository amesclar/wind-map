import { useEffect, useState } from 'react';

/** The Network Information API's connection object, which most browsers do not expose (SCRUM-520). */
interface NetworkInformation {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
}

function connection(): NetworkInformation | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { connection?: NetworkInformation }).connection;
}

/**
 * True when the browser says the link is metered or slow (SCRUM-520): Save-Data is on, or the
 * effective type is 2G. Chrome and Android browsers expose this; a browser without the API always
 * answers false, so nothing is guessed from the platform or the clock.
 */
export function isSlowLink(): boolean {
  const net = connection();
  if (!net) return false;
  if (net.saveData === true) return true;
  return net.effectiveType === '2g' || net.effectiveType === 'slow-2g';
}

/**
 * Follows the browser's connection, so switching on Save-Data or dropping to 2G applies at once
 * (SCRUM-520). The change event is the only notification the API offers, and some browsers expose
 * the object without it, so both are checked before listening.
 */
export function useSlowLink(): boolean {
  const [slow, setSlow] = useState(isSlowLink);
  useEffect(() => {
    const net = connection();
    if (!net?.addEventListener || !net.removeEventListener) return;
    const update = () => setSlow(isSlowLink());
    net.addEventListener('change', update);
    update(); // the property may have changed between the first render and this effect
    return () => net.removeEventListener?.('change', update);
  }, []);
  return slow;
}
