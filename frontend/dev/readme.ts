// The cards of the README's picture, with made-up values; scripts/readme-picture.mjs takes the picture.
import './ha-stubs';
import '../src/index';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike } from '../src/types';
import { message } from './states';

const HASS: HassLike = {
  config: { unit_system: { temperature: '°C', volume: 'L' } },
  locale: { language: 'en-GB', time_format: '24' },
};

/** A full card, and a compact card of 3 columns and 3 rows of the sections view; in px. */
const WIDTH = { full: 310, compact: 150 } as const;
const COMPACT_HEIGHT = 184;

/** The time at which the animations stand still, in ms: the waves of a heating run are then in the water. */
const ANIMATION_TIME = 1500;

const CARDS = [
  { theme: 'light', state: 'Half used', layout: 'full' },
  { theme: 'dark', state: 'Heating run', layout: 'full' },
  { theme: 'light', state: 'Half used', layout: 'compact' },
] as const;

async function show(picture: HTMLElement): Promise<void> {
  const since = new Date(new Date().setHours(13, 5, 0, 0)).toISOString();
  const cards = CARDS.map(({ theme, state, layout }) => {
    const card = document.createElement('hot-water-tank-card');
    const options: CardOptions = { ...DEFAULT_OPTIONS, layout };
    Object.assign(card, { hass: HASS, options, message: message(state, { since }) });
    card.className = theme;
    card.style.width = `${String(WIDTH[layout])}px`;
    if (layout === 'compact') card.style.height = `${String(COMPACT_HEIGHT)}px`;
    card.style.color = 'var(--primary-text-color)';
    picture.append(card);
    return card;
  });
  await Promise.all(cards.map((card) => card.updateComplete));
  for (const card of cards) {
    for (const animation of card.shadowRoot?.getAnimations() ?? []) {
      animation.pause();
      animation.currentTime = ANIMATION_TIME;
    }
  }
  document.body.dataset['ready'] = 'true';
}

const picture = document.querySelector<HTMLElement>('#picture');
if (picture) void show(picture);
