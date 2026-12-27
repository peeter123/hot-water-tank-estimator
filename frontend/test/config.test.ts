import { afterEach, describe, expect, test, vi } from 'vitest';
import { mockTank } from '../dev/mock-tank';
import { CARD_TAG, HotWaterTankCard } from '../src/card';
import { EDITOR_TAG } from '../src/editor';
import { registerCardPicker } from '../src/index';
import { parseConfig, type CardConfig } from '../src/lib/config';
import { defineOnce } from '../src/lib/define';
import { sampleTank } from '../src/lib/sample';
import { calendarDay } from '../src/lib/format';
import { DEFAULT_OPTIONS } from '../src/types';
import { configured, hassWith, MockConnection, query, settle, textOf } from './connection';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const TYPE = 'custom:hot-water-tank-card';
const TANK = { id: 'tank-a', identifiers: [['hot_water_tank_estimator', 'entry-a']] };
const OTHER = { id: 'lamp', identifiers: [['demo', 'lamp']] };

async function shown(config: CardConfig, tank = mockTank()) {
  const connection = new MockConnection();
  const card = await configured({ device_id: 'tank-a', ...config }, hassWith(connection));
  connection.last.send(tank);
  await settle(card);
  return card;
}

/** The colour of the water gradient's stop at a height of the tank, 0-1. */
const water = (card: HotWaterTankCard, height: number): string | null | undefined =>
  [...(card.shadowRoot?.querySelectorAll('linearGradient[id$="-water"] stop') ?? [])]
    .find((stop) => Math.abs(Number(stop.getAttribute('offset')) - height) < 1e-6)
    ?.getAttribute('stop-color');

describe('Card configuration', () => {
  test('the defaults', () => {
    expect(parseConfig({ type: TYPE })).toEqual({ deviceId: undefined, options: DEFAULT_OPTIONS });
  });

  test('empty options count as not set', () => {
    const empty = {
      device_id: '',
      layout: null,
      heater: '',
      pipes: null,
      heating_effect: null,
      low_minutes: null,
      colors: { cold: null },
    };
    expect(parseConfig(empty)).toEqual({ deviceId: undefined, options: DEFAULT_OPTIONS });
  });

  test('Added from the picker: configured with the one tank and showing its values in the full layout', async () => {
    const connection = new MockConnection();
    const hass = hassWith(connection, { devices: { lamp: OTHER, 'tank-a': TANK } });
    const stub = HotWaterTankCard.getStubConfig(hass);
    expect(stub).toEqual({ device_id: 'tank-a' });
    const card = await configured({ type: TYPE, ...stub }, hass);
    connection.last.send(mockTank());
    await settle(card);
    expect(connection.last.message.device_id).toBe('tank-a');
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    expect(query(card, '.use')).not.toBeNull();
    expect(query(card, '.sample-note')).toBeNull();
  });

  test('the stub config without a tank is empty', () => {
    expect(HotWaterTankCard.getStubConfig({ devices: { lamp: OTHER } })).toEqual({});
    expect(HotWaterTankCard.getStubConfig()).toEqual({});
  });

  test('the stub config takes the first of several tanks', () => {
    const second = { id: 'tank-b', identifiers: [['hot_water_tank_estimator', 'entry-b']] };
    const devices = { lamp: OTHER, 'tank-a': TANK, 'tank-b': second };
    expect(HotWaterTankCard.getStubConfig({ devices })).toEqual({ device_id: 'tank-a' });
  });

  test('a frozen configuration', () => {
    const frozen = Object.freeze({
      type: TYPE,
      low_minutes: 5,
      colors: Object.freeze({ cold: Object.freeze([0, 0, 255]) }),
    });
    const card = document.createElement(CARD_TAG);
    expect(() => {
      card.setConfig(frozen);
    }).not.toThrow();
    expect(card.options.colors.cold).toBe('#0000ff');
  });

  test('a list as a choice is a wrong value', () => {
    expect(() => parseConfig({ layout: ['full'] })).toThrow('layout must be full or compact');
  });

  test.each(['2026-01-15T00:05:00', '2026-01-15T23:55:00'])('the sample was charged today, at %s', (time) => {
    const now = new Date(time).getTime();
    expect(calendarDay(undefined, Date.parse(sampleTank(now).heat.since))).toBe(calendarDay(undefined, now));
  });

  test('No device chosen: sample values, said to be sample values, and no subscription', async () => {
    const connection = new MockConnection();
    const card = await configured({ type: TYPE }, hassWith(connection));
    expect(textOf(card, '.sample-note')).toBe('Sample Values');
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    expect(textOf(card, '.minutes')).toBe('31 min 25–37 min Shower Left');
    expect(card.shadowRoot?.querySelectorAll('button')).toHaveLength(0);
    expect(connection.calls).toHaveLength(0);
  });

  test.each([
    [{ layout: 'small' }, 'layout must be full or compact'],
    [{ heater: 'gas' }, 'heater must be coil or element'],
    [{ pipes: 'curved' }, 'pipes must be straight or bent'],
    [{ heating_effect: 'fire' }, 'heating_effect must be waves, patches, halo or none'],
    [{ low_minutes: 61 }, 'low_minutes must be a number from 0 to 60'],
    [{ low_minutes: -1 }, 'low_minutes must be a number from 0 to 60'],
    [{ low_minutes: '10' }, 'low_minutes must be a number from 0 to 60'],
    [{ low_minutes: Number.NaN }, 'low_minutes must be a number from 0 to 60'],
    [{ device_id: 5 }, 'device_id must be the ID of a tank device'],
    [{ colors: 'red' }, 'colors must hold the colours cold, medium and hot'],
  ])('a wrong value names the option: %o', (config, message) => {
    const card = document.createElement(CARD_TAG);
    expect(() => {
      card.setConfig(config);
    }).toThrow(message);
  });

  test('Wrong layout: the error names layout and the two values', () => {
    expect(() => parseConfig({ layout: 'small' })).toThrow('layout must be full or compact');
  });

  test('Wrong heater: the error names heater and the two values', () => {
    expect(() => parseConfig({ heater: 'gas' })).toThrow('heater must be coil or element');
  });
});

describe('Colour options', () => {
  test('a hex colour or the list of the colour selector', () => {
    expect(parseConfig({ colors: { cold: '#00FF00', hot: [1, 16, 255] } }).options.colors).toEqual({
      cold: '#00ff00',
      medium: DEFAULT_OPTIONS.colors.medium,
      hot: '#0110ff',
    });
  });

  test.each(['red', '#fff', '#12345', 'url(x)', '#000000;}', 7, [[1, 2]], [[1, 2, 256]], [[1.5, 2, 3]]])(
    'anything else is an error that names the colour: %o',
    (medium) => {
      expect(() => parseConfig({ colors: { medium } })).toThrow('colors.medium must be a colour as #rrggbb');
    },
  );

  test('Own medium colour: water at 38 C has it, 10 C and 60 C keep the default blue and red', async () => {
    const profile = Array.from({ length: 81 }, (_, i) => (i < 27 ? 10 : i < 54 ? 38 : 60));
    const tank = { ...mockTank(), layers: { unusable: 0.15, sensor: 0.58, profile } };
    const card = await shown({ colors: { medium: '#00ff00' } }, tank);
    expect([water(card, 0), water(card, 0.5), water(card, 1)]).toEqual(['#039be5', '#00ff00', '#db4437']);
  });

  test('Lukewarm water: a clear yellow at 25 C, the default blue up to 15 C', async () => {
    const profile = Array.from({ length: 81 }, (_, i) => (i < 40 ? 15 : 25));
    const card = await shown({}, { ...mockTank(), layers: { unusable: 0.15, sensor: 0.58, profile } });
    expect([water(card, 0), water(card, 1)]).toEqual(['#039be5', '#ffd54f']);
  });

  test('Low charge: the hot layer at 45 C has a colour between the medium and the hot colour', async () => {
    const card = await shown({}, mockTank({ charged: 45 }));
    expect(water(card, 1)).toBe('color-mix(in oklab, #db4437 31.8%, #ffa726)');
  });
});

describe('Loaded twice', () => {
  test('a second copy keeps the card working and lists it in the picker once', async () => {
    registerCardPicker();
    registerCardPicker();
    expect(window.customCards?.filter((entry) => entry.type === CARD_TAG)).toEqual([
      expect.objectContaining({ name: 'Hot Water Tank', preview: true }),
    ]);
    class Copy extends HTMLElement {}
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    defineOnce(CARD_TAG, Copy);
    expect(customElements.get(CARD_TAG)).toBe(HotWaterTankCard);
    const card = await configured({ type: TYPE }, hassWith(new MockConnection()));
    expect(textOf(card, '.hot-water b')).toBe('128 L');
  });

  test('other entries of the picker stay', () => {
    const target = { customCards: [{ type: 'other', name: 'Other', description: '', preview: false }] };
    registerCardPicker(target);
    expect(target.customCards.map((entry) => entry.type)).toEqual(['other', CARD_TAG]);
  });
});

describe('the editor and the sizes', () => {
  test('the card gives its editor', () => {
    expect(HotWaterTankCard.getConfigElement().localName).toBe(EDITOR_TAG);
  });

  test('Compact layout: 6 columns and 3 rows, at least 3 columns; full: always 12 columns', () => {
    const card = document.createElement(CARD_TAG);
    card.setConfig({ type: TYPE });
    // The full layout's rows also hold against a saved `rows: 3` of a card that was compact before.
    expect(card.getGridOptions()).toEqual({ columns: 12, min_columns: 12, rows: 'auto', min_rows: 9 });
    expect(card.getCardSize()).toBe(9);
    card.setConfig({ type: TYPE, layout: 'compact' });
    expect(card.getGridOptions()).toEqual({ columns: 6, rows: 3, min_columns: 3, min_rows: 3 });
    expect(card.getCardSize()).toBe(3);
  });
});
