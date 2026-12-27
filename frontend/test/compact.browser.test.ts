/// <reference types="@vitest/browser-playwright" />
// The compact layout in the sections view, and the keyboard, in Chromium.
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mockTank } from '../dev/mock-tank';
import { message, STATES } from '../dev/states';
import { DEFAULT_OPTIONS, type CardMessage, type CardOptions } from '../src/types';
import { METRIC, mount, type Mounted } from './mount';

const THEME =
  '--card-background-color:#fff;--primary-text-color:#212121;--secondary-text-color:#727272;' +
  '--secondary-background-color:#e5e5e5;--divider-color:#e0e0e0;--primary-color:#03a9f4';

/**
 * The width of 3 and of 6 columns of a section, whose width is 320 to 500 px with 12 columns and gaps of 8 px, and the
 * height of 3 rows of 56 px.
 */
const COLUMNS = { 3: [74, 119], 6: [156, 246] } as const;
const ROWS_3 = 3 * 56 + 2 * 8;

const EVERY_STATE: [string, CardMessage][] = [
  ...STATES.map((state): [string, CardMessage] => [state, message(state)]),
  ['Long', { ...mockTank({ showerRunning: true }), shower_minutes: 188 }],
];

beforeAll(async () => {
  await page.viewport(800, 900);
});

afterEach(() => {
  document.body.replaceChildren();
});

async function card(data: CardMessage, options: Partial<CardOptions>, width: number): Promise<Mounted> {
  const cell = document.createElement('div');
  cell.style.cssText = `width:${String(width)}px;height:${String(ROWS_3)}px;font-family:Roboto,sans-serif;${THEME}`;
  document.body.append(cell);
  return mount(data, options, METRIC, cell);
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const box = (element: Element): Box => element.getBoundingClientRect();
const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

function expectFit(mounted: Mounted, context: string): void {
  const frame = box(mounted.one('ha-card'));
  expect(frame.bottom - frame.top, `${context}: the card is 3 rows high`).toBeCloseTo(ROWS_3, 0);
  const texts = mounted.all('.big, .row .content > span, .reason, .sample-note');
  const drawn = mounted.all('.outer, .arrow');
  for (const element of [...texts, ...drawn]) {
    const found = box(element);
    expect(
      found.left >= frame.left - 0.5 && found.right <= frame.right + 0.5,
      `${context}: ${element.getAttribute('class') ?? element.tagName} is cut off at a side`,
    ).toBe(true);
    expect(
      found.top >= frame.top - 0.5 && found.bottom <= frame.bottom + 0.5,
      `${context}: ${element.getAttribute('class') ?? element.tagName} is cut off at the top or bottom`,
    ).toBe(true);
  }
  for (const text of texts) {
    for (const shape of drawn) {
      expect(overlap(box(text), box(shape)), `${context}: ${text.textContent.trim()} overlaps the tank`).toBe(false);
    }
  }
  for (const element of mounted.all('.card, .compact, .reason, .row, .row .content, .big')) {
    expect(element.scrollWidth, `${context}: ${element.className} is wider than its place`).toBeLessThanOrEqual(
      element.clientWidth + 1,
    );
  }
  const tank = box(mounted.one('.outer'));
  expect(tank.bottom - tank.top, `${context}: the tank is too small to read`).toBeGreaterThan(50);
}

describe.each([3, 6] as const)('Compact layout at %s columns', (columns) => {
  test.each(COLUMNS[columns])('every state fits in %s px by 3 rows', async (width) => {
    for (const pipes of ['straight', 'bent'] as const) {
      for (const [name, data] of EVERY_STATE) {
        const mounted = await card(data, { layout: 'compact', pipes }, width);
        expectFit(mounted, `${name}, ${pipes}, ${String(width)} px`);
        mounted.card.parentElement?.remove();
      }
    }
  });
});

test('Compact layout: the tank and the shower minutes, and no heater, sensor marker, bar, icon or other figures', async () => {
  const mounted = await card(
    mockTank({ run: 12, flow: 50, return: 42, heatBelow: 3, showerRunning: true }),
    { ...DEFAULT_OPTIONS, layout: 'compact' },
    246,
  );
  expect(mounted.all('.water, .pipes, .flow').length).toBeGreaterThanOrEqual(3);
  expect(mounted.text('.row')).toBe('31 min Shower Left');
  for (const selector of [
    'ha-icon',
    '.heater',
    '.effect',
    '.marker',
    '.labels',
    '.use',
    '.statuses',
    '.range',
    '.hot-water',
  ])
    expect(mounted.all(selector), selector).toHaveLength(0);
  expect(mounted.all('.row')).toHaveLength(1);
});

test('the tank stands beside the minutes on a wide card and above them on a narrow one', async () => {
  const wide = await card(mockTank(), { layout: 'compact' }, 156);
  expect(box(wide.one('.compact .drawing')).right).toBeLessThanOrEqual(box(wide.one('.row')).left + 0.5);
  const narrow = await card(mockTank(), { layout: 'compact' }, 119);
  expect(box(narrow.one('.compact .drawing')).bottom).toBeLessThanOrEqual(box(narrow.one('.row')).top + 0.5);
});

/** The space left of the drawing and right of the minutes, inside the card. */
function margins(mounted: Mounted): [number, number] {
  const frame = box(mounted.one('ha-card'));
  return [box(mounted.one('.compact .drawing')).left - frame.left, frame.right - box(mounted.one('.row')).right];
}

describe.each(['straight', 'bent'] as const)('the content is centred, with %s pipes', (pipes) => {
  test.each([31, 188])('%s minutes at 246 px in the grid and in a wide masonry card', async (minutes) => {
    for (const [width, height] of [
      [246, `${String(ROWS_3)}px`],
      [500, 'auto'],
    ] as const) {
      const mounted = await card({ ...mockTank(), shower_minutes: minutes }, { layout: 'compact', pipes }, width);
      mounted.card.parentElement?.style.setProperty('height', height);
      const context = `${String(width)} px`;
      const [left, right] = margins(mounted);
      expect(Math.abs(left - right), context).toBeLessThanOrEqual(2);
      const drawing = box(mounted.one('.compact .drawing'));
      // As wide as the drawing's shape at its height, so that no space hides inside it.
      const shape = (pipes === 'bent' ? 188 : 130) / 362;
      expect(drawing.right - drawing.left, context).toBeCloseTo((drawing.bottom - drawing.top) * shape, 0);
      const tank = box(mounted.one('.outer'));
      expect(tank.bottom - tank.top, context).toBeGreaterThan(90);
      mounted.card.parentElement?.remove();
    }
  });
});

test('a sample card fits with its note', async () => {
  for (const width of [...COLUMNS[3], ...COLUMNS[6]]) {
    const cell = document.createElement('div');
    cell.style.cssText = `width:${String(width)}px;height:${String(ROWS_3)}px;${THEME}`;
    const element = document.createElement('hot-water-tank-card');
    element.setConfig({ layout: 'compact' });
    cell.append(element);
    document.body.append(cell);
    await element.updateComplete;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- both are in every configured card
    const frame = box(element.shadowRoot!.querySelector('ha-card')!);
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const note = box(element.shadowRoot!.querySelector('.sample-note')!);
    expect(note.bottom).toBeLessThanOrEqual(frame.bottom);
    expect(frame.bottom - frame.top).toBeCloseTo(ROWS_3, 0);
    cell.remove();
  }
});

describe.each(['full', 'compact'] as const)('Read-only by keyboard, %s layout', (layout) => {
  test('Enter and space open the details, and the focus is visible', async () => {
    const data = mockTank();
    const mounted = await card(data, { layout }, layout === 'full' ? 460 : 246);
    if (layout === 'full') mounted.card.parentElement?.style.removeProperty('height');
    const opened: string[] = [];
    mounted.card.addEventListener('hass-more-info', (event) => {
      opened.push((event as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const { entities } = data;
    const expected =
      layout === 'full'
        ? [entities.tank_sensor, entities.shower_minutes, entities.shower_litres, entities.tank_litres]
        : [entities.shower_minutes];
    for (const entityId of expected) {
      await userEvent.tab();
      const focused = mounted.root.activeElement as HTMLElement;
      expect(focused.tagName).toBe('BUTTON');
      expect(getComputedStyle(focused).outlineStyle).toBe('solid');
      opened.length = 0;
      await userEvent.keyboard('{Enter}');
      await userEvent.keyboard(' ');
      expect(opened).toEqual([entityId, entityId]);
    }
  });
});
