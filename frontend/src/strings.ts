// Every text the card shows, in English: labels in title case, sentences and texts for screen readers as sentences. A
// number and its unit are always joined by a no-break space.

export const NBSP = '\xa0';

/** The units of the card's figures, as Home Assistant writes them. */
export const UNITS = {
  celsius: '°C',
  fahrenheit: '°F',
  degree: '°',
  litres: 'L',
  gallons: 'gal',
  energy: 'kWh',
} as const;

export const STRINGS = {
  top: 'Top',
  bottom: 'Bottom',
  sensor: 'Sensor',
  noValue: 'N/A',
  minutes: 'min',
  showerLeft: 'Shower Left',
  range: (low: number, high: number): string => `${String(low)}–${String(high)}${NBSP}min`,
  /** Read out before the coil's temperatures; not shown. */
  flow: 'flow',
  return: 'return',
  showerWater: 'Shower Water',
  hotWater: 'Hot Water',
  heating: 'Heating',
  recovery: 'Heat Recovery',
  shower: 'Shower Running',
  heatBelow: (amount: string): string => `+${amount} Not Hot Yet`,
  barTitle: 'Estimated Heat Distribution',
  since: (time: string): string => `Since${NBSP}${time}`,
  left: 'Left',
  showers: 'Showers',
  other: 'Other Draws',
  loss: 'Standing Loss',
  tank: (litres: string): string => `Hot water tank with ${litres} of hot water`,
  noTank: 'Hot water tank without values',
  waiting: 'Waiting for the first readings of the tank',
  not_loaded: 'The tank is not loaded',
  not_found: 'The tank was not found',
  unauthorized: 'No access to this tank',
  sample: 'Sample Values',
} as const;

/** The card's entry in the card picker. */
export const CARD_PICKER = {
  name: 'Hot Water Tank',
  description: 'The water in the tank, the shower minutes left and the heat used since the last charge.',
} as const;

/** The visual editor: the label of each field, its helper text where a label is not enough, and the choices. */
export const EDITOR = {
  labels: {
    device_id: 'Tank',
    layout: 'Layout',
    heater: 'Heater',
    pipes: 'Water Pipes',
    heating_effect: 'Heating Effect',
    low_minutes: 'Low Warning Below',
    colors: 'Water Colours',
    cold: 'Cold',
    medium: 'Medium',
    hot: 'Hot',
  },
  helpers: {
    device_id: 'Without a tank the card shows sample values.',
    layout: 'Compact shows only the tank and the shower minutes.',
    heater: 'Changes only the drawing. A heat pump boiler uses Coil.',
    heating_effect: 'How the warmth in the water is drawn during a heating run.',
    low_minutes: 'The shower minutes turn amber below this and red below half of it. 0 turns the warning off.',
    colors: `The colours of water at 15${NBSP}°C, 38${NBSP}°C and 60${NBSP}°C. To remove an own colour, delete it in the YAML.`,
  },
  options: {
    layout: { full: 'Full', compact: 'Compact' },
    heater: { coil: 'Coil', element: 'Element' },
    pipes: { straight: 'Straight', bent: 'Bent' },
    heating_effect: { waves: 'Waves', patches: 'Patches', halo: 'Halo', none: 'None' },
  },
} as const;

/** Errors in the card's configuration, shown by Home Assistant. */
export const CONFIG_ERRORS = {
  choice: (option: string, values: readonly string[]): string =>
    `${option} must be ${values.slice(0, -1).join(', ')} or ${values[values.length - 1] ?? ''}`,
  device: 'device_id must be the ID of a tank device',
  lowMinutes: 'low_minutes must be a number from 0 to 60',
  colors: 'colors must hold the colours cold, medium and hot',
  color: (name: string): string => `colors.${name} must be a colour as #rrggbb or as [red, green, blue] from 0 to 255`,
} as const;
