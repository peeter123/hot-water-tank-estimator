// The preview page (`bun run dev`): the card from the source in every state, with controls for the options, the
// theme, the units and the width. The controls are also query parameters, for example
// ?state=Heating+run&theme=dark&width=300&heater=element.
import './ha-form-stub';
import './ha-stubs';
import '../src/index';
import type { CardConfig } from '../src/lib/config';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike } from '../src/types';
import { message, STATES } from './states';

/** Without a device the card shows sample values. */
const SAMPLE = 'Sample values';

const SELECTS = {
  view: ['cards', 'editor'],
  layout: ['full', 'compact'],
  /** The columns of a section that the compact card takes. */
  columns: ['6', '3'],
  state: ['all', ...STATES, SAMPLE],
  heater: ['coil', 'element'],
  pipes: ['straight', 'bent'],
  effect: ['waves', 'patches', 'halo', 'none'],
  theme: ['light', 'dark'],
  units: ['metric', 'us'],
} as const;

/** The height of 3 rows of the sections view. */
const COMPACT_HEIGHT = 3 * 56 + 2 * 8;

/** The width of a number of columns of a section: 12 columns with gaps of 8 px. */
const columnsWidth = (section: number, columns: number): number =>
  (columns * (section - 11 * 8)) / 12 + (columns - 1) * 8;

/** The start time of the made-up tanks: 13:05 today. */
const today1305 = (): Date => new Date(new Date().setHours(13, 5, 0, 0));

/** The visual editor of each layout, with the card it configures beside it. */
function editors(hass: HassLike): HTMLElement[] {
  return (['full', 'compact'] as const).map((layout) => {
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = `Editor, ${layout} layout`;
    const editor = document.createElement('hot-water-tank-card-editor');
    const card = document.createElement('hot-water-tank-card');
    let config: CardConfig = layout === 'full' ? { device_id: 'tank-a' } : { device_id: 'tank-a', layout };
    const show = (): void => {
      card.setConfig(config);
      card.message = message('Half used', { since: today1305().toISOString() });
      card.style.height = config['layout'] === 'compact' ? `${String(COMPACT_HEIGHT)}px` : 'auto';
      card.style.width = config['layout'] === 'compact' ? '200px' : '380px';
    };
    Object.assign(editor, { hass });
    editor.setConfig(config);
    editor.addEventListener('config-changed', (event) => {
      config = (event as CustomEvent<{ config: CardConfig }>).detail.config;
      editor.setConfig(config);
      show();
    });
    card.hass = hass;
    show();
    const panel = document.createElement('div');
    panel.className = 'editor';
    panel.append(editor, card);
    figure.append(caption, panel);
    return figure;
  });
}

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
    const layout = value('layout') as CardOptions['layout'];
    const options: CardOptions = {
      ...DEFAULT_OPTIONS,
      layout,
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
    const since = today1305();
    // One tank was last charged two days ago, so that the start time shows its weekday.
    const earlier = new Date(since);
    earlier.setDate(earlier.getDate() - 2);
    if (value('view') === 'editor') {
      cards.replaceChildren(...editors(hass));
      return;
    }
    const states = value('state') === 'all' ? [...STATES, SAMPLE] : [value('state')];
    cards.replaceChildren(
      ...states.map((state) => {
        const figure = document.createElement('figure');
        const caption = document.createElement('figcaption');
        caption.textContent = state;
        const card = document.createElement('hot-water-tank-card');
        if (state === SAMPLE) {
          const { heater, pipes, heating_effect, low_minutes } = options;
          card.setConfig({ layout, heater, pipes, heating_effect, low_minutes });
          card.hass = hass;
        } else {
          Object.assign(card, {
            hass,
            options,
            message: message(state, {
              sensorHeight: Number(value('sensor')) / 100,
              since: (state === 'Almost empty' ? earlier : since).toISOString(),
            }),
          });
        }
        const section = Number(value('width'));
        const compact = layout === 'compact';
        figure.style.width = `${String(compact ? columnsWidth(section, Number(value('columns'))) : section)}px`;
        if (compact) card.style.height = `${String(COMPACT_HEIGHT)}px`;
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
