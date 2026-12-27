// What the card draws from: the message of the integration's subscription, the card's options and the parts of
// Home Assistant's `hass` object that decide units and formats.

/** A tank with an estimate. Temperatures are in C, volumes in L, heat in kWh and heights 0-1 from the bottom. */
export interface TankData {
  status: 'ok';
  volume: number;
  t_charged: number;
  t_cold: number;
  layers: {
    /** The share that is never drawn hot, at the bottom. */
    unusable: number;
    /** The height of the tank sensor. */
    sensor: number;
    /** The temperature at even heights from the bottom to the top. */
    profile: readonly number[];
  };
  tank_sensor: number | null;
  heat_below: number;
  tank_litres: number;
  shower_litres: number;
  shower_minutes: number;
  minutes_low: number;
  minutes_high: number;
  heating: boolean;
  recovery_until: string | null;
  flow: number | null;
  return: number | null;
  shower_until: string | null;
  heat: { since: string; left: number; showers: number; other: number; loss: number };
  entities: Readonly<Record<'tank_litres' | 'shower_litres' | 'shower_minutes' | 'tank_sensor', string | null>>;
}

/** The message of the subscription: only `ok` has values. */
export type TankMessage = TankData | { status: 'waiting' | 'not_loaded' };

/** What the card shows: the subscription's message, or why the subscription gave no values. */
export type CardMessage = TankMessage | { status: 'not_found' | 'unauthorized' };

export type Layout = 'full' | 'compact';
export type Heater = 'coil' | 'element';
export type Pipes = 'straight' | 'bent';
export type HeatingEffect = 'waves' | 'patches' | 'halo' | 'none';

/** The water colours as hex colours, #rrggbb. */
export interface WaterColors {
  cold: string;
  medium: string;
  hot: string;
}

/** The options that change how the card draws, named as in the card's configuration. */
export interface CardOptions {
  layout: Layout;
  heater: Heater;
  pipes: Pipes;
  heating_effect: HeatingEffect;
  low_minutes: number;
  colors: WaterColors;
}

export const DEFAULT_OPTIONS: CardOptions = {
  layout: 'full',
  heater: 'coil',
  pipes: 'straight',
  heating_effect: 'waves',
  low_minutes: 10,
  colors: { cold: '#039be5', medium: '#ffa726', hot: '#db4437' },
};

/** The integration's domain: of the tank's device identifiers and of the subscription's command. */
export const DOMAIN = 'hot_water_tank_estimator';

/** The part of Home Assistant's WebSocket connection (home-assistant-js-websocket) that the subscription uses. */
export interface ConnectionLike {
  /** False while the socket is closed. */
  connected?: boolean;
  subscribeMessage(
    callback: (message: CardMessage) => void,
    message: { type: string; device_id: string },
    options: { resubscribe: false },
  ): Promise<() => unknown>;
  addEventListener(type: 'ready' | 'disconnected', listener: () => void): void;
  removeEventListener(type: 'ready' | 'disconnected', listener: () => void): void;
}

/** A device of the registry, as far as the card reads it. */
export interface DeviceLike {
  id: string;
  identifiers?: readonly (readonly string[])[];
}

/** The parts of `hass` that decide units, number format and times, and where the tank's values come from. */
export interface HassLike {
  connection?: ConnectionLike;
  devices?: Readonly<Record<string, DeviceLike>>;
  config?: { unit_system?: { temperature?: string; volume?: string }; time_zone?: string };
  locale?: { language?: string; number_format?: string; time_format?: string; time_zone?: string };
}
