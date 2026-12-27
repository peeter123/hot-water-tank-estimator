// The preview page (`bun run dev`): the card from the source in every state, with controls for the options, the
// theme, the units and the width. The controls are also query parameters, for example
// ?state=Heating+run&theme=dark&width=300&heater=element.
import './ha-stubs';
import '../src/card';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike } from '../src/types';
import { message, STATES } from './states';

const SELECTS = {
  state: ['all', ...STATES],
  heater: ['coil', 'element'],
  pipes: ['straight', 'bent'],
  effect: ['waves', 'patches', 'halo', 'none'],
  theme: ['light', 'dark'],
  units: ['metric', 'us'],
} as const;

const NUMBERS = {
  width: { value: 460, min: 260, max: 600, step: 10 },
  sensor: { value: 58, min: 20, max: 80, step: 1 },
  low: { value: 10, min: 0, max: 60, step: 1 },
} as const;

function start(controls: HTMLFormElement, cards: HTMLElement): void {
  const params = new URLSearchParams(location.search);
  const control = (name: string, input: HTMLInputElement | HTMLSelectElement): void => {
    const label = document.createElement('label');
    input.name = name;
    label.append(`${name} `, input);
    controls.append(label);
  };
  for (const [name, values] of Object.entries(SELECTS)) {
    const select = document.createElement('select');
    for (const value of values) select.add(new Option(value));
    select.value = params.get(name) ?? values[0];
    control(name, select);
  }
  for (const [name, { value, min, max, step }] of Object.entries(NUMBERS)) {
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: String(step) });
    input.value = params.get(name) ?? String(value);
    control(name, input);
  }

  const draw = (): void => {
    const values = new FormData(controls);
    const value = (name: string): string => {
      const entry = values.get(name);
      return typeof entry === 'string' ? entry : '';
    };
    document.body.className = value('theme');
    const options: CardOptions = {
      ...DEFAULT_OPTIONS,
      heater: value('heater') as CardOptions['heater'],
      pipes: value('pipes') as CardOptions['pipes'],
      heating_effect: value('effect') as CardOptions['heating_effect'],
      low_minutes: Number(value('low')),
    };
    const us = value('units') === 'us';
    const hass: HassLike = {
      config: { unit_system: us ? { temperature: '°F', volume: 'gal' } : { temperature: '°C', volume: 'L' } },
      locale: { language: 'en-GB', time_format: '24' },
    };
    const since = new Date(new Date().setHours(13, 5, 0, 0));
    // One tank was last charged two days ago, so that the start time shows its weekday.
    const earlier = new Date(since);
    earlier.setDate(earlier.getDate() - 2);
    const states = value('state') === 'all' ? STATES : [value('state')];
    cards.replaceChildren(
      ...states.map((state) => {
        const figure = document.createElement('figure');
        const caption = document.createElement('figcaption');
        caption.textContent = state;
        const card = document.createElement('hot-water-tank-card');
        Object.assign(card, {
          hass,
          options,
          message: message(state, {
            sensorHeight: Number(value('sensor')) / 100,
            since: (state === 'Almost empty' ? earlier : since).toISOString(),
          }),
        });
        figure.style.width = `${value('width')}px`;
        figure.append(caption, card);
        return figure;
      }),
    );
  };

  controls.addEventListener('input', draw);
  controls.addEventListener('submit', (event) => {
    event.preventDefault();
  });
  draw();
}

const controls = document.querySelector<HTMLFormElement>('#controls');
const cards = document.querySelector<HTMLElement>('#cards');
if (controls && cards) start(controls, cards);
