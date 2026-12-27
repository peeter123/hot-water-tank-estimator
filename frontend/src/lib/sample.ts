// The values a card without a device shows, in the card picker for example: a made-up 285 L tank that is about half
// used. No entity is behind them.
import type { TankData } from '../types';

/** The thermocline runs from 37.5 % to 72.5 % of the height, from 14 C to 57 C. */
const profile = Array.from(
  { length: 81 },
  (_, i) => Math.round((14 + 43 * Math.min(1, Math.max(0, (i / 80 - 0.375) / 0.35))) * 10) / 10,
);

/** `now` is also the sample's last charge, which is so on the current day in every time zone. */
export function sampleTank(now: number): TankData {
  return {
    status: 'ok',
    volume: 285,
    t_charged: 57,
    t_cold: 14,
    layers: { unusable: 0.15, sensor: 0.58, profile },
    tank_sensor: 54,
    heat_below: 0,
    tank_litres: 128,
    shower_litres: 230,
    shower_minutes: 31,
    minutes_low: 25,
    minutes_high: 37,
    heating: false,
    recovery_until: null,
    flow: null,
    return: null,
    shower_until: null,
    heat: { since: new Date(now).toISOString(), left: 6.41, showers: 3.31, other: 0.33, loss: 0.4 },
    entities: { tank_litres: null, shower_litres: null, shower_minutes: null, tank_sensor: null },
  };
}
