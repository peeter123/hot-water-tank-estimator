// The card's configuration: its check, with an error that names the option, and the tank of the stub config.
import { CONFIG_ERRORS } from '../strings';
import {
  DEFAULT_OPTIONS,
  DOMAIN,
  type CardOptions,
  type HassLike,
  type HeatingEffect,
  type Heater,
  type Layout,
  type Pipes,
  type WaterColors,
} from '../types';

/** A card's configuration as it comes from YAML or the editor. */
export type CardConfig = Readonly<Record<string, unknown>>;

export const CHOICES = {
  layout: ['full', 'compact'] satisfies Layout[],
  heater: ['coil', 'element'] satisfies Heater[],
  pipes: ['straight', 'bent'] satisfies Pipes[],
  heating_effect: ['waves', 'patches', 'halo', 'none'] satisfies HeatingEffect[],
} as const;

export const COLOR_NAMES = ['cold', 'medium', 'hot'] as const;
export const LOW_MINUTES = { min: 0, max: 60 } as const;

export interface ParsedConfig {
  /** Undefined: the card shows sample values. */
  deviceId: string | undefined;
  options: CardOptions;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** An option that YAML or the editor left empty counts as not set. */
export const isUnset = (value: unknown): value is undefined | null | '' =>
  value === undefined || value === null || value === '';

function choice<Name extends keyof typeof CHOICES>(config: CardConfig, name: Name): CardOptions[Name] {
  const value = config[name];
  if (isUnset(value)) return DEFAULT_OPTIONS[name];
  const values: readonly string[] = CHOICES[name];
  if (typeof value === 'string' && values.includes(value)) return value as CardOptions[Name];
  throw new Error(CONFIG_ERRORS.choice(name, values));
}

const isChannel = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;

/**
 * A colour as #rrggbb, from that form or from the list [red, green, blue] of the editor's colour selector; undefined
 * for anything else. Only what this returns goes into a style.
 */
export function hexColor(value: unknown): string | undefined {
  if (typeof value === 'string') return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isChannel)) return undefined;
  return `#${value.map((channel: number) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function colors(value: unknown): WaterColors {
  const result = { ...DEFAULT_OPTIONS.colors };
  if (isUnset(value)) return result;
  if (!isRecord(value)) throw new Error(CONFIG_ERRORS.colors);
  for (const name of COLOR_NAMES) {
    if (isUnset(value[name])) continue;
    const color = hexColor(value[name]);
    if (color === undefined) throw new Error(CONFIG_ERRORS.color(name));
    result[name] = color;
  }
  return result;
}

function lowMinutes(value: unknown): number {
  if (isUnset(value)) return DEFAULT_OPTIONS.low_minutes;
  if (typeof value !== 'number' || !(value >= LOW_MINUTES.min && value <= LOW_MINUTES.max))
    throw new Error(CONFIG_ERRORS.lowMinutes);
  return value;
}

/** Checks a configuration and fills in the defaults; throws an error that names the wrong option. */
export function parseConfig(config: CardConfig): ParsedConfig {
  const device = config['device_id'];
  if (!isUnset(device) && typeof device !== 'string') throw new Error(CONFIG_ERRORS.device);
  return {
    deviceId: isUnset(device) ? undefined : device,
    options: {
      layout: choice(config, 'layout'),
      heater: choice(config, 'heater'),
      pipes: choice(config, 'pipes'),
      heating_effect: choice(config, 'heating_effect'),
      low_minutes: lowMinutes(config['low_minutes']),
      colors: colors(config['colors']),
    },
  };
}

/** The configuration of a card added from the card picker: the first tank, when there is one. */
export function stubConfig(hass: HassLike | undefined): { device_id?: string } {
  const tank = Object.values(hass?.devices ?? {}).find((device) =>
    device.identifiers?.some(([domain]) => domain === DOMAIN),
  );
  return tank ? { device_id: tank.id } : {};
}
