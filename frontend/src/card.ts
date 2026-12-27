import { css, html, LitElement, type TemplateResult } from 'lit';
import { defineOnce } from './lib/define';

export const CARD_TAG = 'hot-water-tank-card';
export const CARD_NAME = 'Hot water tank';

export class HotWaterTankCard extends LitElement {
  static override styles = css`
    .name {
      padding: 16px;
    }
  `;

  override render(): TemplateResult {
    return html`<ha-card><div class="name">${CARD_NAME}</div></ha-card>`;
  }
}

defineOnce(CARD_TAG, HotWaterTankCard);

declare global {
  interface HTMLElementTagNameMap {
    [CARD_TAG]: HotWaterTankCard;
  }
}
