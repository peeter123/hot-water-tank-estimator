// The states of the preview page, each with a made-up message.
import type { TankMessage } from '../src/types';
import { mockTank, type MockState } from './mock-tank';

/** The overrides of each state with values; they are applied to the base tank of mock-tank.ts. */
export const VALUES = {
  'Just charged': { f: 0, sensor: 56.8, showers: 0, other: 0, loss: 0 },
  'Half used': {},
  'Almost empty': { f: 0.82, sensor: 15.4, showers: 29, other: 3, loss: 2.5 },
  'Heating run': { f: 0.421, run: 12, flow: 50, return: 42, sensor: 36.5, showers: 24, other: 3, loss: 4 },
  'Heat recovery': { heatBelow: 4.2, recovering: true },
  Shower: { f: 0.3, showerRunning: true, sensor: 55.1, showers: 6 },
  'Heat below the hot layer': { heatBelow: 3 },
  'Sensor unavailable': { sensor: null },
} as const satisfies Record<string, Partial<MockState>>;

export const STATES = [...Object.keys(VALUES), 'Waiting', 'Not loaded'];

export function message(state: string, overrides: Partial<MockState> = {}): TankMessage {
  if (state === 'Waiting') return { status: 'waiting' };
  if (state === 'Not loaded') return { status: 'not_loaded' };
  return mockTank({ ...VALUES[state as keyof typeof VALUES], ...overrides });
}
