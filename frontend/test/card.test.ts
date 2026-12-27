import { afterEach, describe, expect, test } from 'vitest';
import { CARD_NAME, CARD_TAG, HotWaterTankCard } from '../src/card';
import '../src/index';

afterEach(() => {
  document.body.replaceChildren();
});

describe('the card', () => {
  test('the entry registers the element', () => {
    expect(customElements.get(CARD_TAG)).toBe(HotWaterTankCard);
  });

  test('shows its name', async () => {
    const card = document.createElement(CARD_TAG);
    document.body.append(card);
    await card.updateComplete;
    expect(card.shadowRoot?.textContent.trim()).toBe(CARD_NAME);
  });
});
