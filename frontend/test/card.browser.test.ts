import { afterEach, expect, test } from 'vitest';
import { CARD_TAG } from '../src/card';

afterEach(() => {
  document.body.replaceChildren();
});

test('the name is visible in a browser', async () => {
  const card = document.createElement(CARD_TAG);
  document.body.append(card);
  await card.updateComplete;
  const name = card.shadowRoot?.querySelector('.name');
  expect(name?.getBoundingClientRect().height).toBeGreaterThan(0);
});
