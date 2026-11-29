/**
 * The saved-location marker icon and pop-up (SCRUM-369).
 *
 * These are pure builders: a location plus its forecast in, Leaflet icon or HTML out. They lived in
 * `MapView.tsx`, where the component's effect code hid them; the pop-up is covered on its own by
 * `popupTime.test` and `tideBlock.test`.
 */

import L from 'leaflet';
import type { SavedLocation, UnitSystem, WeatherForecastResponse, WindSpeedUnit } from '../types';
import { generateWindBarbSvg } from './WindBarb';
import { BARB_OUTLINES } from './WindOverlay';
import { escapeHtml } from '../utils/html';
import { formatDirection, formatSpeed, formatTemperature } from '../utils/units';

const LOCATION_BARB_SIZE = 44;
const SELECTED_LOCATION_BARB_SIZE = 52;
// Drawn until a location's forecast has loaded.
const PLACEHOLDER_WIND = { speedKnots: 10, directionDeg: 180, tempF: 50 };

/** Marker for a location the model has no wind for (SCRUM-225): a neutral no-data glyph,
 * never a calm barb that claims the wind is 0 kn. */
function noWindBarbSvg(size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 50 50" role="img" aria-label="No wind data" focusable="false"><title>No wind data</title><circle cx="25" cy="25" r="9" fill="none" stroke="#9ca3af" stroke-width="2.5"/><line x1="18.6" y1="18.6" x2="31.4" y2="31.4" stroke="#9ca3af" stroke-width="2.5" stroke-linecap="round"/></svg>`;
}

/**
 * Saved-location marker: a labelled wind barb, larger and glowing when selected. It carries the same
 * crisp outline as the grid barbs (SCRUM-218), so one look covers every base map.
 */
export function buildLocationIcon(
  weather: WeatherForecastResponse | undefined,
  isSelected: boolean,
): L.DivIcon {
  const size = isSelected ? SELECTED_LOCATION_BARB_SIZE : LOCATION_BARB_SIZE;
  const current = weather?.current;
  const noData =
    current !== undefined &&
    (typeof current.wind_speed_knots !== 'number' || typeof current.wind_direction_deg !== 'number');
  const svg = noData
    ? noWindBarbSvg(size)
    : generateWindBarbSvg({
        speedKnots: current?.wind_speed_knots ?? PLACEHOLDER_WIND.speedKnots,
        directionDeg: current?.wind_direction_deg ?? PLACEHOLDER_WIND.directionDeg,
        tempF: current?.temperature_f ?? PLACEHOLDER_WIND.tempF,
        size,
        showLabel: true,
        outlines: BARB_OUTLINES,
      });
  const glow = isSelected ? 'scale-110 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]' : '';
  return L.divIcon({
    className: 'wind-barb-marker',
    html: `<div class="relative cursor-pointer transition-transform duration-200 ${glow}">${svg}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Popup HTML for a saved location. All location text is escaped. */
export function buildLocationPopup(
  loc: SavedLocation,
  weather: WeatherForecastResponse | undefined,
  unitSystem: UnitSystem,
  speedUnit: WindSpeedUnit,
  validTimeLabel: string | null = null,
): string {
  const current = weather?.current;
  const temp = current ? formatTemperature(current, unitSystem) : '--';
  const speed = current ? formatSpeed(current, 'speed', speedUnit) : '--';
  const gust = current ? formatSpeed(current, 'gust', speedUnit) : '--';
  const direction = current ? formatDirection(current) : '--';
  const region =
    [loc.admin1, loc.country].filter(Boolean).join(', ') ||
    `${loc.latitude.toFixed(2)}°, ${loc.longitude.toFixed(2)}°`;
  return `
    <div style="font-family: inherit; font-size: 12px; line-height: 1.4;">
      <div style="font-weight: 700; color: #f3f4f6; margin-bottom: 2px;">${escapeHtml(loc.name)}</div>
      <div style="color: #9ca3af; font-size: 11px; margin-bottom: 6px;">${escapeHtml(region)}</div>
      <div style="display: flex; gap: 8px; font-weight: 600;">
        <span style="color: #38bdf8;">💨 ${speed}</span>
        <span style="color: #fb923c;">⚡ G: ${gust}</span>
        <span style="color: #4ade80;">🌡️ ${temp}</span>
      </div>
      <div style="margin-top: 4px; color: #a3a3a3; font-size: 11px;">🧭 ${escapeHtml(direction)}</div>
      ${validTimeLabel ? `<div style="margin-top: 2px; color: #9ca3af; font-size: 11px;">🕒 ${escapeHtml(validTimeLabel)}</div>` : ''}
      <div data-tide-slot data-tide-lat="${loc.latitude}" data-tide-lon="${loc.longitude}"></div>
    </div>
  `;
}
