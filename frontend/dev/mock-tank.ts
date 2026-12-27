// Made-up messages of the integration for the preview page and the tests. They follow the model's formulas (design
// decisions 1 and 2 of the change, described in docs/model.md) and the rounding of the integration's message.
import type { TankData } from '../src/types';

export interface MockState {
  volume: number;
  usable: number;
  /** The thermocline width, 0-1. */
  width: number;
  charged: number;
  cold: number;
  mix: number;
  /** The shower flow and its range in L/min. */
  showerFlow: number;
  flowRange: readonly [number, number];
  /** The cold fraction of the model, 0-1. */
  f: number;
  /** The heat below the hot layer in K. */
  heatBelow: number;
  /** With a run active: the heat of the run that reached the tank in K. */
  run?: number;
  sensorHeight: number;
  sensor: number | null;
  flow: number | null;
  return: number | null;
  /** The energy sums since the last charge in K. */
  showers: number;
  other: number;
  loss: number;
  showerRunning: boolean;
  recovering: boolean;
  since: string;
}

export const BASE: MockState = {
  volume: 285,
  usable: 0.85,
  width: 0.35,
  charged: 57,
  cold: 14,
  mix: 38,
  showerFlow: 7.5,
  flowRange: [6.2, 9.2],
  f: 0.4,
  heatBelow: 0,
  sensorHeight: 0.58,
  sensor: 54,
  flow: null,
  return: null,
  showers: 10,
  other: 1,
  loss: 1.2,
  showerRunning: false,
  recovering: false,
  since: '2026-01-15T13:05:00+00:00',
};

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const round = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits;

/** The temperature profile of the layers, at 81 even heights from the bottom. */
export function mockProfile(state: MockState): number[] {
  const { charged, cold } = state;
  const span = charged - cold;
  const run = state.run ?? 0;
  const f = clamp(state.run === undefined ? state.f : state.f + run / span, 0, 1);
  const unusable = 1 - state.usable;
  const boundary = Math.min(1, unusable + f);
  const half = Math.max(0, Math.min(state.width / 2, boundary - unusable + 0.05, boundary, 1 - boundary));
  const base = (y: number): number => {
    if (boundary <= 0) return charged;
    if (half <= 0) return y <= boundary ? cold : charged;
    return cold + span * clamp((y - boundary + half) / (2 * half), 0, 1);
  };
  const ramp = (y: number): number => clamp((y - unusable + 0.05) / 0.1, 0, 1);
  const at = (x: number, y: number): number => Math.max(base(y), cold + x * ramp(y));
  const heat = state.heatBelow + run;
  let x = 0;
  if (heat > 0) {
    const mean = (rise: number): number => {
      let sum = 0;
      for (let i = 0; i < 2000; i++) sum += at(rise, (i + 0.5) / 2000) - base((i + 0.5) / 2000);
      return sum / 2000;
    };
    if (mean(span) <= heat) {
      x = span;
    } else {
      let low = 0;
      let high = span;
      for (let i = 0; i < 25; i++) {
        const middle = (low + high) / 2;
        if (mean(middle) < heat) low = middle;
        else high = middle;
      }
      x = (low + high) / 2;
    }
  }
  return Array.from({ length: 81 }, (_, i) => round(at(x, i / 80), 1));
}

export function mockTank(overrides: Partial<MockState> = {}): TankData {
  const state = { ...BASE, ...overrides };
  const { volume, charged, cold } = state;
  const capacity = (1.163 * volume) / 1000;
  const tank = Math.max(0, volume * (state.usable - state.f));
  const shower = charged > state.mix ? (tank * (charged - cold)) / (state.mix - cold) : tank;
  const heating = state.run !== undefined;
  const later = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  return {
    status: 'ok',
    volume,
    t_charged: charged,
    t_cold: cold,
    layers: { unusable: round(1 - state.usable, 3), sensor: state.sensorHeight, profile: mockProfile(state) },
    tank_sensor: state.sensor,
    heat_below: round(state.heatBelow * capacity, 2),
    tank_litres: Math.round(tank),
    shower_litres: Math.round(shower),
    shower_minutes: Math.round(shower / state.showerFlow),
    minutes_low: Math.round(shower / state.flowRange[1]),
    minutes_high: Math.round(shower / state.flowRange[0]),
    heating,
    recovery_until: !heating && state.recovering ? later : null,
    flow: heating ? state.flow : null,
    return: heating ? state.return : null,
    shower_until: state.showerRunning ? later : null,
    heat: {
      since: state.since,
      left: round((tank * 1.163 * (charged - cold)) / 1000, 2),
      showers: round(capacity * state.showers, 2),
      other: round(capacity * state.other, 2),
      loss: round(capacity * state.loss, 2),
    },
    entities: {
      tank_litres: 'sensor.tank_hot_water_remaining',
      shower_litres: 'sensor.tank_shower_water',
      shower_minutes: 'sensor.tank_shower_time',
      tank_sensor: 'sensor.tank_sensor_temperature',
    },
  };
}
