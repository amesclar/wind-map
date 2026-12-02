/** App-wide defaults (SCRUM-92). Keep in step with backend/app/config.py. */

export const DEFAULT_MODEL = 'best_match';
export const DEFAULT_TIMEZONE = 'America/Los_Angeles';

/** Timezones offered in the Preferences pop-up. */
export const TIMEZONES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { id: 'America/Denver', label: 'Mountain (MT)' },
  { id: 'America/Chicago', label: 'Central (CT)' },
  { id: 'America/New_York', label: 'Eastern (ET)' },
  { id: 'UTC', label: 'UTC' },
  { id: 'Europe/London', label: 'London (GMT)' },
  { id: 'Europe/Paris', label: 'Paris (CET)' },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)' },
];

/** Default map view when no location is selected yet (Oak Harbor, WA). */
export const DEFAULT_MAP_CENTER: [number, number] = [48.2939, -122.6064];
/** Zoom 10 opens on the coast at harbour scale, and the startup fly-to keeps it (SCRUM-343). */
export const DEFAULT_MAP_ZOOM = 10;

/** localStorage keys. */
export const STORAGE_KEYS = {
  tileLayer: 'map_tile_layer',
  cartoApiKey: 'carto_api_key',
  windOverlayVisible: 'wind_overlay_visible',
  windColorOverlayVisible: 'wind_color_overlay_visible',
  windColorHighContrast: 'wind_color_high_contrast',
  waterCurrentsVisible: 'water_currents_visible',
  waterWavesVisible: 'water_waves_visible',
  seamarks: 'map_seamarks_visible',
  bcDepth: 'nonna_bc_visible',
  clouds: 'map_satellite_clouds_visible',
  unitSystem: 'unit_system',
  speedUnit: 'speed_unit',
  dirDisplay: 'dir_display',
  timezone: 'timezone',
} as const;
