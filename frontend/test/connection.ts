// A stand-in for Home Assistant's WebSocket connection: it records each subscription and lets a test answer it.
import '../dev/ha-stubs';
import '../src/index';
import type { HotWaterTankCard } from '../src/card';
import type { CardConfig } from '../src/lib/config';
import type { CardMessage, ConnectionLike, HassLike } from '../src/types';
import { METRIC, spaced } from './mount';

export interface Call {
  message: { type: string; device_id: string };
  options: { resubscribe: false };
  /** Sends an event of the subscription. */
  send: (message: CardMessage) => void;
  /** Answers the command: the subscription is open. */
  accept: () => Promise<void>;
  /** Answers the command with an error of the server. */
  refuse: (code: string) => Promise<void>;
  unsubscribed: number;
}

/** Lets the card's promise handlers and its update run. */
export async function settle(card?: HotWaterTankCard): Promise<void> {
  for (let i = 0; i < 4; i++) await Promise.resolve();
  await card?.updateComplete;
}

export class MockConnection implements ConnectionLike {
  connected = true;
  readonly calls: Call[] = [];
  private readonly listeners = new Map<string, Set<() => void>>();

  subscribeMessage(
    callback: (message: CardMessage) => void,
    message: Call['message'],
    options: Call['options'],
  ): Promise<() => unknown> {
    return new Promise((resolve, reject) => {
      const call: Call = {
        message,
        options,
        send: callback,
        accept: async () => {
          resolve(() => {
            call.unsubscribed++;
          });
          await settle();
        },
        refuse: async (code) => {
          // Home Assistant's errors are plain objects with a code, not Error instances.
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
          reject({ code, message: code });
          await settle();
        },
        unsubscribed: 0,
      };
      this.calls.push(call);
    });
  }

  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, (this.listeners.get(type) ?? new Set()).add(listener));
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: 'ready' | 'disconnected'): void {
    this.connected = type === 'ready';
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  get listening(): number {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }

  get last(): Call {
    const call = this.calls.at(-1);
    if (!call) throw new Error('no subscription');
    return call;
  }
}

export const hassWith = (connection: ConnectionLike, more: Partial<HassLike> = {}): HassLike => ({
  ...METRIC,
  connection,
  ...more,
});

/** A card as Home Assistant makes it: configured, then given `hass` and put into the page. */
export async function configured(
  config: CardConfig,
  hass: HassLike,
  parent: ParentNode = document.body,
): Promise<HotWaterTankCard> {
  const card = document.createElement('hot-water-tank-card');
  card.setConfig(config);
  card.hass = hass;
  parent.append(card);
  await settle(card);
  return card;
}

export const query = (card: HotWaterTankCard, selector: string): HTMLElement | null =>
  card.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;

/** The text of an element with a plain space between its parts, or null without one. */
export const textOf = (card: HotWaterTankCard, selector: string): string | null => {
  const found = query(card, selector);
  return found ? spaced(found) : null;
};
