/** Display formatting for forecast values (SCRUM-92). Used by the map and barb popups. */
import { knotsToUnit, SPEED_UNIT_LABEL } from '@chart-render/units';
import type { UnitSystem, WeatherForecastPoint, WindSpeedUnit } from '../types';

// The conversion and its labels live in packages/chart-render (SCRUM-697), so the pop-ups and the
// map's colour scale can never disagree; these re-exports keep the app's formatters on them.
export { knotsToUnit, SPEED_UNIT_LABEL };

/** Shown wherever a value is missing (SCRUM-225): a fabricated 0 or 32 would read as calm. */
export const NO_DATA = 'No data';

type SpeedPoint = Pick<
  WeatherForecastPoint,
  `wind_${'speed' | 'gust'}_${WindSpeedUnit}`
>;

/** Wind speed or gust in the chosen unit, e.g. "14 kt" or "25.9 km/h"; "No data" when missing. */
export function formatSpeed(pt: SpeedPoint, kind: 'speed' | 'gust', unit: WindSpeedUnit): string {
  const value = pt[`wind_${kind}_${unit}`];
  return typeof value === 'number' ? `${value} ${SPEED_UNIT_LABEL[unit]}` : NO_DATA;
}

/** Knots converted and rounded, matching the whole-number legend ticks (SCRUM-124). */
export function roundKnotsInUnit(knots: number, unit: WindSpeedUnit): number {
  return Math.round(knotsToUnit(knots, unit));
}

/**
 * A knot value converted for display, e.g. "12.8 kt" or "14 kt" (SCRUM-126). Grid barbs carry
 * only knots, unlike a full forecast point which already has every unit.
 */
export function formatKnotsInUnit(knots: number, unit: WindSpeedUnit): string {
  return `${Number(knotsToUnit(knots, unit).toFixed(1))} ${SPEED_UNIT_LABEL[unit]}`;
}

/** Temperature rounded to a whole degree, e.g. "54°F" or "12°C"; "No data" when missing. */
export function formatTemperature(
  pt: Pick<WeatherForecastPoint, 'temperature_f' | 'temperature_c'>,
  system: UnitSystem,
): string {
  const value = system === 'imperial' ? pt.temperature_f : pt.temperature_c;
  return typeof value === 'number' ? `${Math.round(value)}°${system === 'imperial' ? 'F' : 'C'}` : NO_DATA;
}

/** Temperature from a source that only carries °F, e.g. "54°F" or "12°C" (SCRUM-126). */
export function formatTemperatureFromF(tempF: number, system: UnitSystem): string {
  return system === 'imperial' ? `${Math.round(tempF)}°F` : `${Math.round(((tempF - 32) * 5) / 9)}°C`;
}

const CARDINALS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
] as const;

/** 16-point cardinal for a direction in degrees, e.g. "SW" for 220° (SCRUM-126). */
export function degreesToCardinal(deg: number): string {
  return CARDINALS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

/** Wind direction in whole degrees true, normalized to 0–359, e.g. "220°T". */
export function formatDegreesTrue(deg: number): string {
  const rounded = Math.round(((deg % 360) + 360) % 360);
  return `${rounded >= 360 ? 0 : rounded}°T`;
}

/** Cardinal plus degrees, e.g. "SW (220°)"; "No data" when the direction is missing. */
export function formatDirection(pt: Pick<WeatherForecastPoint, 'wind_direction_cardinal' | 'wind_direction_deg'>): string {
  if (typeof pt.wind_direction_deg !== 'number' || pt.wind_direction_cardinal === null) return NO_DATA;
  return `${pt.wind_direction_cardinal} (${Math.round(pt.wind_direction_deg)}°)`;
}
