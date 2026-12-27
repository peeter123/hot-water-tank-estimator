// What the visual editor shows and saves. The fields show the defaults, but a default that the user did not choose
// is not written into the configuration.
import { EDITOR } from '../strings';
import { DEFAULT_OPTIONS, DOMAIN } from '../types';
import { CHOICES, COLOR_NAMES, hexColor, isRecord, isUnset, LOW_MINUTES, type CardConfig } from './config';

type Choice = keyof typeof CHOICES;

export interface Field {
  name: string;
  selector?: Readonly<Record<string, unknown>>;
  /** Home Assistant's dropdown has no button to clear it, which would leave it blank while the card shows the default. */
  required?: boolean;
  type?: 'expandable';
  schema?: readonly Field[];
}

const select = (name: Choice): Field => ({
  name,
  required: true,
  selector: {
    select: {
      mode: 'dropdown',
      options: CHOICES[name].map((value) => ({
        value,
        label: (EDITOR.options[name] as Readonly<Record<string, string>>)[value],
      })),
    },
  },
});

const FULL_SCHEMA: readonly Field[] = [
  { name: 'device_id', selector: { device: { filter: { integration: DOMAIN } } } },
  select('layout'),
  select('heater'),
  select('pipes'),
  select('heating_effect'),
  {
    name: 'low_minutes',
    selector: { number: { ...LOW_MINUTES, step: 1, mode: 'box', unit_of_measurement: 'min' } },
  },
  {
    name: 'colors',
    type: 'expandable',
    schema: COLOR_NAMES.map((name) => ({ name, selector: { color_rgb: {} } })),
  },
];

/** The compact layout draws no heater, so its fields are hidden; the configuration keeps their values. */
const COMPACT_SCHEMA = FULL_SCHEMA.filter((field) => field.name !== 'heater' && field.name !== 'heating_effect');

export const editorSchema = (layout: unknown): readonly Field[] =>
  layout === 'compact' ? COMPACT_SCHEMA : FULL_SCHEMA;

export const fieldLabel = ({ name }: Field): string =>
  (EDITOR.labels as Readonly<Record<string, string>>)[name] ?? name;

export const fieldHelper = ({ name }: Field): string =>
  (EDITOR.helpers as Readonly<Record<string, string>>)[name] ?? '';

const SIMPLE_DEFAULTS: Readonly<Record<Choice | 'low_minutes', string | number>> = {
  layout: DEFAULT_OPTIONS.layout,
  heater: DEFAULT_OPTIONS.heater,
  pipes: DEFAULT_OPTIONS.pipes,
  heating_effect: DEFAULT_OPTIONS.heating_effect,
  low_minutes: DEFAULT_OPTIONS.low_minutes,
};

/** The list [red, green, blue] of the colour selector. */
const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The form's data: the configuration with the defaults filled in, except for the fields the user just emptied. */
export function formData(config: CardConfig, emptied: ReadonlySet<string> = new Set()): Record<string, unknown> {
  const data: Record<string, unknown> = { ...config };
  for (const [name, value] of Object.entries(SIMPLE_DEFAULTS))
    if (isUnset(data[name]) && !emptied.has(name)) data[name] = value;
  const set = isRecord(config['colors']) ? config['colors'] : {};
  data['colors'] = Object.fromEntries(
    COLOR_NAMES.map((name) => [name, channels(hexColor(set[name]) ?? DEFAULT_OPTIONS.colors[name])]),
  );
  return data;
}

/** The configuration after the form reported `value`, given the configuration before. */
export function configFromForm(previous: CardConfig, value: Readonly<Record<string, unknown>>): CardConfig {
  const defaults: Readonly<Record<string, string | number>> = SIMPLE_DEFAULTS;
  const config: Record<string, unknown> = Object.fromEntries(
    Object.entries(value).filter(([name, entry]) => {
      if (name === 'colors') return false;
      if (name === 'device_id') return !isUnset(entry);
      if (!(name in defaults)) return true;
      return !isUnset(entry) && (!isUnset(previous[name]) || entry !== defaults[name]);
    }),
  );
  const before = isRecord(previous['colors']) ? previous['colors'] : {};
  const chosen = isRecord(value['colors']) ? value['colors'] : {};
  const colors: Record<string, unknown> = {};
  for (const name of COLOR_NAMES) {
    const color = hexColor(chosen[name]);
    if (color === undefined) continue;
    // An unchanged colour keeps the form it has in the configuration.
    if (color === hexColor(before[name])) colors[name] = before[name];
    else if (color !== DEFAULT_OPTIONS.colors[name]) colors[name] = chosen[name];
  }
  if (Object.keys(colors).length > 0) config['colors'] = colors;
  return config;
}
