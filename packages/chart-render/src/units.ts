/**
 * The units the shared chart maths speaks (SCRUM-697).
 *
 * These are display enums, not an application's domain types: a module here takes plain numbers
 * and one of these values, so wind-map's and the planner's `types.ts` stay on their own side of
 * the seam.
 */

export type WindSpeedUnit = 'knots' | 'kmh' | 'mph' | 'ms';
export type UnitSystem = 'imperial' | 'metric';

export const SPEED_UNIT_LABEL: Record<WindSpeedUnit, string> = {
  knots: 'kt',
  kmh: 'km/h',
  mph: 'mph',
  ms: 'm/s',
};

/** Knots per one unit of each display unit (1 kt = 1.852 km/h = 1.15078 mph = 0.514444 m/s). */
const KNOTS_PER_UNIT: Record<WindSpeedUnit, number> = { knots: 1, kmh: 1.852, mph: 1.15078, ms: 0.514444 };

/** A speed in knots converted to the display unit (SCRUM-124). */
export function knotsToUnit(knots: number, unit: WindSpeedUnit): number {
  return knots * KNOTS_PER_UNIT[unit];
}
