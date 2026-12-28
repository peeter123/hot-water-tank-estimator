// Takes the picture of the card for the README, docs/images/card.png, from dev/readme.html: `bun run picture`.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const path = (/** @type {string} */ relative) => fileURLToPath(new URL(relative, import.meta.url));

const server = await createServer({ root: path('../') });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 });
  // The same time of day in every picture.
  await page.clock.setFixedTime(new Date('2026-01-15T14:00:00'));
  await page.goto(new URL('dev/readme.html', server.resolvedUrls?.local[0]).href);
  await page.locator('body[data-ready]').waitFor();
  await page.locator('#picture').screenshot({ path: path('../../docs/images/card.png'), omitBackground: true });
} finally {
  await browser.close();
  await server.close();
}
