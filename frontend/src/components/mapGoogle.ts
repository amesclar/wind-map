/**
 * Google satellite base (SCRUM-311): its imagery may only be drawn by Maps JavaScript in a session
 * the server opens, so the browser asks for one, then hands the returned tile template to Leaflet.
 * Google's terms forbid saving the imagery, so the export controls are disabled on this base; the
 * two messages below say so and are re-exported through `mapTiles.ts`.
 */

export const GOOGLE_SATELLITE_ATTRIBUTION = '&copy; <a href="https://www.google.com/maps">Google</a>';
export const GOOGLE_SATELLITE_ATTRIBUTION_TEXT = '© Google';
export const GOOGLE_MAP_EXPORT_DISABLED_TOOLTIP =
  'Export is disabled on Google Maps. Switch to OSM, CARTO, NOAA chart or Esri Satellite to export.';
export const GOOGLE_MAP_EXPORT_DISABLED_REASON =
  'Map image/PDF export is disabled on Google Maps due to licensing restrictions. Switch to OSM, CARTO, NOAA chart or Esri Satellite to export.';

export interface GoogleSessionData {
  session: string;
  expiry: number;
  tile_url: string;
  attribution: string;
}

let sessionPromise: Promise<GoogleSessionData> | null = null;

export async function fetchGoogleSession(): Promise<GoogleSessionData> {
  if (!sessionPromise) {
    sessionPromise = fetch('/api/map/google-session')
      .then((res) => {
        if (!res.ok) throw new Error(`Google session failed: ${res.status}`);
        return res.json() as Promise<GoogleSessionData>;
      })
      .catch((err) => {
        sessionPromise = null;
        throw err;
      });
  }
  return sessionPromise;
}

export function resetGoogleSessionCache(): void {
  sessionPromise = null;
}
