// What the card shows besides the values: the warning on the minutes, the heater's state, the flow at the outlet and
// the parts of the bar.
import type { TankData } from '../types';

export type Warning = 'none' | 'warning' | 'alarm';

/** Amber below `lowMinutes`, red below half of it; 0 turns both off. */
export function lowWarning(minutes: number, lowMinutes: number): Warning {
  if (lowMinutes <= 0 || minutes >= lowMinutes) return 'none';
  return minutes < lowMinutes / 2 ? 'alarm' : 'warning';
}

/** True while an end time of the message lies ahead. */
const ahead = (time: string | null, now: number): boolean => time !== null && Date.parse(time) > now;

export type HeaterState = 'idle' | 'heating' | 'recovery';

export function heaterState(data: TankData, now: number): HeaterState {
  if (data.heating) return 'heating';
  return ahead(data.recovery_until, now) ? 'recovery' : 'idle';
}

export const showerFlows = (data: TankData, now: number): boolean => ahead(data.shower_until, now);

/** The next time at which what the card shows changes without a new message, or undefined. */
export function nextChange(data: TankData, now: number): number | undefined {
  const times = [data.shower_until, data.recovery_until]
    .filter((time): time is string => time !== null)
    .map((time) => Date.parse(time))
    .filter((time) => time > now);
  return times.length > 0 ? Math.min(...times) : undefined;
}

export type BarPart = 'left' | 'showers' | 'other' | 'loss';

export interface BarSegment {
  part: BarPart;
  /** In kWh. */
  value: number;
  /** The share of the bar's width, 0-1. */
  share: number;
}

/** The parts of the bar, whose full width is their sum. */
export function barSegments(heat: TankData['heat']): BarSegment[] {
  const parts = ['left', 'showers', 'other', 'loss'] as const;
  const total = parts.reduce((sum, part) => sum + Math.max(0, heat[part]), 0);
  return parts.map((part) => {
    const value = Math.max(0, heat[part]);
    return { part, value, share: total > 0 ? value / total : 0 };
  });
}
