import { html, LitElement, type PropertyValues, type TemplateResult } from 'lit';
import { defineOnce } from './lib/define';
import { calendarDay } from './lib/format';
import { nextChange } from './lib/state';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike, type TankMessage } from './types';
import { fullLayout } from './view/full';
import { cardStyles } from './view/styles';

export const CARD_TAG = 'hot-water-tank-card';
export const CARD_NAME = 'Hot water tank';

/**
 * The parts of `hass` that the card draws with. Home Assistant sets a new `hass` at every state change in the house, and
 * the card draws again only when one of these parts is another object. Anything else that has to follow `hass` is added
 * here: without that, `willUpdate` and `updated` do not see the change.
 */
const HASS_PARTS: readonly (keyof HassLike)[] = ['config', 'locale'];
const MINUTE_MS = 60_000;

// Each card numbers the ids inside its drawing, so that several cards on a page share none.
let cards = 0;

export class HotWaterTankCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    options: { attribute: false },
    message: { attribute: false },
  };

  static override styles = cardStyles;

  declare hass: HassLike | undefined;
  declare options: CardOptions;
  /** The last message of the tank; without one the card shows its name. */
  declare message: TankMessage | undefined;

  private readonly drawingId = `tank-${String(++cards)}`;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Set when the time of day asks for a new drawing, whatever else changed. */
  private stale = false;
  /** The time of the last drawing and its calendar day: the bar's start time changes its form at midnight. */
  private drawnAt = 0;
  private day = 0;

  constructor() {
    super();
    this.options = DEFAULT_OPTIONS;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.redraw();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    const stale = this.stale;
    this.stale = false;
    if (stale || !this.hasUpdated || changed.size !== 1 || !changed.has('hass')) return true;
    const before = changed.get('hass');
    return HASS_PARTS.some((part) => before?.[part] !== this.hass?.[part]);
  }

  private redraw(): void {
    this.stale = true;
    this.requestUpdate();
  }

  override render(): TemplateResult {
    const { message } = this;
    if (!message) return html`<ha-card><div class="name">${CARD_NAME}</div></ha-card>`;
    const now = Date.now();
    this.drawnAt = now;
    this.day = calendarDay(this.hass, now);
    const input = { id: this.drawingId, message, options: this.options, hass: this.hass, now };
    return html`<ha-card><div class="card">${fullLayout(input)}</div></ha-card>`;
  }

  protected override updated(): void {
    this.schedule(this.drawnAt);
  }

  /**
   * What changes without a new message: the flow and the heat recovery end at a time of the message, and the calendar day
   * changes at midnight. The timer wakes at least at every full minute, on which midnight falls in every time zone, and
   * draws again only when one of these happened. A wait of at most a minute also cannot overflow `setTimeout`, which
   * would then fire at once, and it catches up after the device slept. `now` is the time of the drawing or of the timer's
   * own check, not a new reading of the clock: an end time that passed since then still has to be planned.
   */
  private schedule(now: number): void {
    clearTimeout(this.timer);
    const { message } = this;
    if (message?.status !== 'ok' || !this.isConnected) return;
    const end = nextChange(message, now);
    const wait = Math.min(MINUTE_MS - (now % MINUTE_MS), end === undefined ? MINUTE_MS : end - now);
    this.timer = setTimeout(() => {
      const then = Date.now();
      if ((end !== undefined && then >= end) || calendarDay(this.hass, then) !== this.day) this.redraw();
      else this.schedule(then);
    }, wait);
  }
}

defineOnce(CARD_TAG, HotWaterTankCard);

declare global {
  interface HTMLElementTagNameMap {
    [CARD_TAG]: HotWaterTankCard;
  }
}
