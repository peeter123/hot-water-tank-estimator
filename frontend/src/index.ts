// The bundle's entry: registers the card and its editor (each module defines its element once) and lists the card in
// the dashboard's card picker. Loading the bundle a second time, for example as a dashboard resource too, adds no
// second entry.
import { CARD_TAG } from './card';
import { CARD_PICKER } from './strings';

/** An entry of Home Assistant's card picker (`window.customCards`). */
export interface CustomCardEntry {
  type: string;
  name: string;
  description: string;
  /** The picker shows the card itself. */
  preview: boolean;
}

declare global {
  interface Window {
    customCards?: CustomCardEntry[];
  }
}

/** Adds the card to the card picker, once, whatever else the list holds. */
export function registerCardPicker(target: { customCards?: CustomCardEntry[] } = window): void {
  const entries = (target.customCards ??= []);
  if (!entries.some((entry) => entry.type === CARD_TAG))
    entries.push({ type: CARD_TAG, ...CARD_PICKER, preview: true });
}

registerCardPicker();
