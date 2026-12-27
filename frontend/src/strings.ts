// Every text the card shows, in English: labels in title case, sentences and texts for screen readers as sentences. A number and its unit are always joined by a no-break space.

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
} as const;
