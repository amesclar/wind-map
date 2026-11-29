/** How long the app waits for a position before opening without one (SCRUM-248). */
export const GEOLOCATION_TIMEOUT_MS = 4000;

/** Resolve with the user's position, or null if unavailable/denied/timed out. */
export function getCurrentPosition(): Promise<GeolocationPosition | null> {
  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
      timeout: GEOLOCATION_TIMEOUT_MS,
    });
  });
}
