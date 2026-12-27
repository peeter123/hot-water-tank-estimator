import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { EDITOR_TAG } from './editor';
import { parseConfig, stubConfig, type CardConfig } from './lib/config';
import { defineOnce } from './lib/define';
import { calendarDay } from './lib/format';
import { sampleTank } from './lib/sample';
import { nextChange } from './lib/state';
import { TankSubscription } from './lib/subscription';
import { CARD_PICKER, STRINGS } from './strings';
import { DEFAULT_OPTIONS, type CardMessage, type CardOptions, type HassLike } from './types';
import { compactLayout } from './view/compact';
import { fullLayout } from './view/full';
import { cardStyles } from './view/styles';

export const CARD_TAG = 'hot-water-tank-card';
export const CARD_NAME = CARD_PICKER.name;

/**
 * The parts of `hass` that the card draws with. Home Assistant sets a new `hass` at every state change in the house, and
 * the card draws again only when one of these parts is another object. Anything else that has to follow `hass` is added
 * here: without that, `willUpdate` and `updated` do not see the change.
 */
const HASS_PARTS: readonly (keyof HassLike)[] = ['config', 'locale', 'connection'];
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
  /** The last message of the tank. Before a configuration and without a message the card shows its name. */
  declare message: CardMessage | undefined;

  private deviceId: string | undefined;
  private configured = false;
  private readonly subscription = new TankSubscription((message) => {
    this.message = message;
  });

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

  static getConfigElement(): HTMLElement {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig(hass?: HassLike): { device_id?: string } {
    return stubConfig(hass);
  }

  /** Called by Home Assistant with the card's configuration; an error here is shown in the card's place. */
  setConfig(config: CardConfig): void {
    const { deviceId, options } = parseConfig(config);
    if (!this.configured || deviceId !== this.deviceId) {
      // Also drops the values of another tank before its own arrive.
      this.message = deviceId === undefined ? sampleTank(Date.now()) : undefined;
    }
    this.configured = true;
    this.deviceId = deviceId;
    this.options = options;
    this.sync();
  }

  /** The size in the sections view: full is always the width of a section, with its own height. */
  getGridOptions(): Readonly<Record<string, number | string>> {
    return this.options.layout === 'compact'
      ? { columns: 6, rows: 3, min_columns: 3, min_rows: 3 }
      : // The rows keep a saved height of the compact card from drawing the full card over the next one.
        { columns: 12, min_columns: 12, rows: 'auto', min_rows: 9 };
  }

  /** The height in the masonry view, in rows of 50 px. */
  getCardSize(): number {
    return this.options.layout === 'compact' ? 3 : 9;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.redraw();
    this.sync();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.subscription.close();
  }

  /** Follows the tank while the card is in the page and has a device. */
  private sync(): void {
    if (this.isConnected) this.subscription.follow(this.hass?.connection, this.deviceId);
  }

  private readonly openDetails = (entityId: string): void => {
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  };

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
    const { message, options } = this;
    if (!message && !this.configured) return html`<ha-card><div class="name">${CARD_NAME}</div></ha-card>`;
    const now = Date.now();
    this.drawnAt = now;
    this.day = calendarDay(this.hass, now);
    const input = { id: this.drawingId, message, options, hass: this.hass, now, open: this.openDetails };
    const compact = options.layout === 'compact';
    return html`<ha-card>
      <div class="card ${compact ? 'small' : ''}">
        ${compact ? compactLayout(input) : fullLayout(input)}
        ${this.configured && this.deviceId === undefined ? html`<div class="sample-note">${STRINGS.sample}</div>` : nothing}
      </div>
    </ha-card>`;
  }

  protected override updated(): void {
    this.sync();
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
