// Puts a card with a made-up message into the page, for the tests.
import '../dev/ha-stubs';
import '../src/card';
import type { HotWaterTankCard } from '../src/card';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike, type CardMessage } from '../src/types';

export const METRIC: HassLike = {
  config: { unit_system: { temperature: '°C', volume: 'L' } },
  locale: { language: 'en-GB', time_format: '24' },
};
export const US: HassLike = { ...METRIC, config: { unit_system: { temperature: '°F', volume: 'gal' } } };

/** The text of an element with a plain space between its parts. */
export function spaced(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const child of copy.querySelectorAll('*')) child.before(' ');
  return copy.textContent.replace(/\s+/g, ' ').trim();
}

// The type parameter is what the caller says the element is.
/* eslint-disable @typescript-eslint/no-unnecessary-type-parameters */
type Query = <E extends Element = HTMLElement>(selector: string) => E;
type QueryAll = <E extends Element = HTMLElement>(selector: string) => E[];
/* eslint-enable @typescript-eslint/no-unnecessary-type-parameters */

export interface Mounted {
  card: HotWaterTankCard;
  root: ShadowRoot;
  /** The type of the found element is the caller's knowledge, as with `querySelector`. */
  one: Query;
  all: QueryAll;
  /** The text of the first match with plain spaces, or null without one. */
  text: (selector: string) => string | null;
  /** The colour of the water gradient's stop at a height, 0-1; the profile has a stop every 1.25 %. */
  water: (height: number) => string | null;
  update: (message: CardMessage) => Promise<void>;
}

export async function mount(
  message: CardMessage,
  options: Partial<CardOptions> = {},
  hass: HassLike = METRIC,
  parent: HTMLElement = document.body,
): Promise<Mounted> {
  const card = document.createElement('hot-water-tank-card');
  Object.assign(card, { hass, options: { ...DEFAULT_OPTIONS, ...options }, message });
  parent.append(card);
  await card.updateComplete;
  const root = card.shadowRoot;
  if (!root) throw new Error('the card has no shadow root');
  const all: QueryAll = <E extends Element>(selector: string): E[] => [...root.querySelectorAll<E>(selector)];
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- see Query
  const one: Query = <E extends Element>(selector: string): E => {
    const found = root.querySelector<E>(selector);
    if (!found) throw new Error(`nothing matches ${selector}`);
    return found;
  };
  return {
    card,
    root,
    one,
    all,
    text: (selector) => {
      const found = root.querySelector(selector);
      return found ? spaced(found) : null;
    },
    water: (height) =>
      all('linearGradient[id$="-water"] stop')
        .find((stop) => Math.abs(Number(stop.getAttribute('offset')) - height) < 1e-6)
        ?.getAttribute('stop-color') ?? null,
    update: async (next) => {
      card.message = next;
      await card.updateComplete;
    },
  };
}
