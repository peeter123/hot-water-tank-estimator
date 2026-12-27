// The figures, the status texts, the warning and the bar.
import { afterEach, describe, expect, test, vi } from 'vitest';
import icons from '../../custom_components/hot_water_tank_estimator/icons.json';
import { mockTank } from '../dev/mock-tank';
import { ALARM_SHARE, LOSS_COLOR, WARNING_SHARE, waterColor } from '../src/lib/colors';
import { clockTime, volume } from '../src/lib/format';
import { barSegments, lowWarning } from '../src/lib/state';
import { DEFAULT_OPTIONS, type HassLike, type TankData } from '../src/types';
import { METRIC, mount, US, type Mounted } from './mount';

const { colors } = DEFAULT_OPTIONS;
const icon = (card: Mounted, row: string): unknown => Reflect.get(card.one(`${row} ha-icon`), 'icon');
const legend = (card: Mounted, part: string): string | null => card.text(`.legend .${part}`);
const width = (card: Mounted, part: string): number => parseFloat(card.one(`.segment.${part}`).style.width);

/** The background of a part of the bar, from its style attribute: happy-dom does not parse colour mixes. */
const colour = (card: Mounted, part: string): string | undefined =>
  /background:\s*([^;]+)/.exec(card.one(`.segment.${part}`).getAttribute('style') ?? '')?.[1];

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('Figures', () => {
  test('Same as the entities: 128 L of hot water, 230 L of shower water and 31 minutes', async () => {
    const card = await mount(mockTank());
    expect(card.text('.hot-water')).toBe('128 L Hot Water');
    expect(card.text('.shower-water')).toBe('230 L Shower Water');
    expect(card.text('.big')).toBe('31 min');
  });

  test('Range of the minutes: 25 to 37 minutes', async () => {
    const card = await mount({ ...mockTank(), shower_minutes: 31, minutes_low: 25, minutes_high: 37 });
    // The range has a line of its own between the number and the label.
    expect(card.text('.minutes')).toBe('31 min 25–37 min Shower Left');
    const lines = card.all('.minutes .content > *').map((line) => line.getAttribute('class')?.split(' ')[0] ?? null);
    expect(lines).toEqual(['big', 'range', null]);
  });

  test('No showers learned yet: no range', async () => {
    const card = await mount({ ...mockTank(), minutes_low: 31, minutes_high: 31 });
    expect(card.text('.minutes .content > span:last-child')).toBe('Shower Left');
    expect(card.all('.range')).toHaveLength(0);
  });

  test('Icons: the figures and the text about heating each have their icon in front', async () => {
    const card = await mount(mockTank({ run: 12 }));
    const entity = icons.entity.sensor;
    expect(icon(card, '.minutes')).toBe(entity.shower_minutes.default);
    expect(icon(card, '.shower-water')).toBe(entity.shower_litres.default);
    expect(icon(card, '.hot-water')).toBe(entity.hot_water_remaining.default);
    expect(icon(card, '.status.heating')).toBe('mdi:heat-wave');
  });

  test('the status texts have their icons', async () => {
    const card = await mount(mockTank({ showerRunning: true, heatBelow: 3 }));
    expect(icon(card, '.status.shower')).toBe('mdi:water');
    expect(icon(card, '.status.heat-below')).toBe('mdi:thermometer-chevron-up');
    for (const element of card.all('ha-icon')) expect(element.getAttribute('aria-hidden')).toBe('true');
  });

  test('Fahrenheit: 57.0 C is shown as 134.6 F, and volumes in US gallons', async () => {
    const card = await mount(mockTank({ sensor: 57 }), {}, US);
    expect(card.text('.label.top')).toBe('134.6 °F Top');
    expect(card.text('.label.sensor')).toBe('134.6 °F Sensor');
    expect(card.text('.label.bottom')).toBe('57.2 °F Bottom');
    expect(card.text('.hot-water')).toBe('34 gal Hot Water');
    expect(card.text('.shower-water')).toBe('61 gal Shower Water');
  });

  test('a number and its unit are joined by a no-break space', async () => {
    const card = await mount(mockTank({ heatBelow: 3 }));
    const text = card.one('.card').textContent;
    expect(text).not.toMatch(/\d +(min|L|kWh|°C|gal)\b/);
    expect(text).toContain('128\xa0L');
  });

  test("numbers follow the user's number format", async () => {
    const card = await mount(mockTank(), {}, { ...METRIC, locale: { number_format: 'decimal_comma' } });
    expect(card.text('.label.sensor')).toBe('54,0 °C Sensor');
    expect(legend(card, 'left')).toBe('Left 6,4 kWh');
  });
});

describe('Low hot water warning', () => {
  const big = async (minutes: number, low: number): Promise<string> => {
    const card = await mount({ ...mockTank(), shower_minutes: minutes }, { low_minutes: low });
    return card.one('.big').className;
  };

  test('Low: below 10, 9 minutes have the warning colour', async () => {
    expect(await big(9, 10)).toBe('big warning');
  });

  test('Very low: below 10, 4 minutes have the alarm colour', async () => {
    expect(await big(4, 10)).toBe('big alarm');
  });

  test('Warning off: with 0, 0 minutes have the normal text colour', async () => {
    expect(await big(0, 0)).toBe('big none');
  });

  test('the limits themselves', () => {
    expect([lowWarning(10, 10), lowWarning(5, 10)]).toEqual(['none', 'warning']);
  });

  // WCAG relative luminance and contrast ratio, with Home Assistant's default theme colours.
  const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = (color: number[]): number => {
    const [r = 0, g = 0, b = 0] = color.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]): number => {
    const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  const mixed = (color: string, share: number, other: string): number[] =>
    rgb(color).map((c, i) => (c * share) / 100 + ((rgb(other)[i] ?? 0) * (100 - share)) / 100);

  test.each([
    ['light', '#ffffff', '#212121', '#727272'],
    ['dark', '#1c1c1c', '#e1e1e1', '#9b9b9b'],
  ])('the text contrast in the %s theme is at least 4.5 to 1', (_theme, background, text, secondary) => {
    const card = rgb(background);
    expect(contrast(rgb(text), card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(secondary), card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(mixed('#ffa600', WARNING_SHARE, text), card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(mixed('#db4437', ALARM_SHARE, text), card)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Estimated heat since the last charge', () => {
  test('Showers, taps and loss: 3.3, 0.3 and 0.4 kWh, widths in proportion to the amounts', async () => {
    const message = mockTank({ showers: 10, other: 1, loss: 1.2 });
    const card = await mount(message);
    expect(legend(card, 'showers')).toBe('Showers 3.3 kWh');
    expect(legend(card, 'other')).toBe('Other Draws 0.3 kWh');
    expect(legend(card, 'loss')).toBe('Standing Loss 0.4 kWh');
    expect(width(card, 'showers') / width(card, 'other')).toBeCloseTo(3.31 / 0.33, 3);
    expect(width(card, 'loss') / width(card, 'other')).toBeCloseTo(0.4 / 0.33, 3);
    expect(barSegments(message.heat).reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(1);
  });

  test('it is named an estimate, with its start time and the colours of the tank', async () => {
    const since = new Date(new Date().setHours(13, 5, 0, 0)).toISOString();
    const card = await mount(mockTank({ since }));
    expect(card.text('.use .title')).toBe('Estimated Heat Distribution Since 13:05');
    expect(colour(card, 'left')).toBe(waterColor(57, colors));
    expect(colour(card, 'showers')).toBe(colors.medium);
    expect(colour(card, 'other')).toBe(waterColor(14, colors));
    expect(colour(card, 'loss')).toBe(LOSS_COLOR);
  });

  test('Charged on an earlier day: Friday 25 December seen on Sunday is "Since Fri 13:05"', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-27T10:00:00') });
    const card = await mount(mockTank({ since: '2026-12-25T13:05:00' }));
    expect(card.text('.since')).toBe('Since Fri 13:05');
  });

  test('Charged more than a week ago: the date and the time, and no weekday', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-27T10:00:00') });
    const card = await mount(mockTank({ since: '2026-12-18T13:05:00' }));
    expect(card.text('.since')).toBe('Since 18 Dec 13:05');
  });

  test('Heat left: 6.4 kWh', async () => {
    const card = await mount(mockTank({ f: 0.4 }));
    expect(legend(card, 'left')).toBe('Left 6.4 kWh');
  });

  test('Just charged: the whole bar is the heat left, the uses 0.0 kWh', async () => {
    const card = await mount(mockTank({ f: 0, showers: 0, other: 0, loss: 0 }));
    expect(card.all('.segment')).toHaveLength(1);
    expect(width(card, 'left')).toBe(100);
    expect(['showers', 'other', 'loss'].map((part) => legend(card, part))).toEqual([
      'Showers 0.0 kWh',
      'Other Draws 0.0 kWh',
      'Standing Loss 0.0 kWh',
    ]);
  });

  test('Own colours: the part for showers has the medium colour of the configuration', async () => {
    const card = await mount(mockTank(), { colors: { ...colors, medium: '#010203' } });
    expect(colour(card, 'showers')).toBe('#010203');
  });

  test('No hot water left: 0.0 kWh left and no part for it', async () => {
    const card = await mount(mockTank({ f: 0.85 }));
    expect(legend(card, 'left')).toBe('Left 0.0 kWh');
    expect(card.all('.segment.left')).toHaveLength(0);
  });

  test('Hot water ran out pressed: the uses start again from 0 at the time of the press', async () => {
    const card = await mount(mockTank());
    const heat: TankData['heat'] = {
      since: new Date(new Date().setHours(18, 40, 0, 0)).toISOString(),
      left: 0,
      showers: 0,
      other: 0,
      loss: 0,
    };
    await card.update({ ...mockTank({ f: 0.85 }), heat });
    expect(['showers', 'other', 'loss'].map((part) => legend(card, part))).toEqual([
      'Showers 0.0 kWh',
      'Other Draws 0.0 kWh',
      'Standing Loss 0.0 kWh',
    ]);
    expect(card.text('.since')).toBe('Since 18:40');
    expect(card.all('.segment')).toHaveLength(0);
  });
});

describe('the day of the start time', () => {
  const shown = (since: string, now: string, hass: HassLike = METRIC): string =>
    clockTime(hass, since, Date.parse(now))
      .replace(/\s/g, ' ')
      // With a numeric hour, as Home Assistant asks for it, engines differ on a zero before the hours under 10.
      .replace(/(^| )0(?=\d:)/, '$1');
  const server = (timeZone: string): HassLike => ({
    config: { time_zone: timeZone },
    locale: { language: 'en-GB', time_format: '24', time_zone: 'server' },
  });

  test('changes at midnight', () => {
    expect(shown('2026-12-27T00:00:00', '2026-12-27T23:59:59')).toBe('0:00');
    expect(shown('2026-12-26T23:59:00', '2026-12-27T00:00:00')).toBe('Sat 23:59');
  });

  test('is the weekday up to 6 calendar days back and the date from 7 on, whatever the hours between', () => {
    expect(shown('2026-12-21T00:00:00', '2026-12-27T23:59:00')).toBe('Mon 0:00');
    expect(shown('2026-12-21T23:59:00', '2026-12-27T00:00:00')).toBe('Mon 23:59');
    expect(shown('2026-12-20T23:59:00', '2026-12-27T00:00:00')).toBe('20 Dec 23:59');
    expect(shown('2026-12-20T00:00:00', '2026-12-27T23:59:00')).toBe('20 Dec 0:00');
  });

  test("is counted in the server's time zone when the user chose it", () => {
    // 23:59 on Saturday and 00:00 on Sunday in Tokyo, the same Saturday morning in New York.
    expect(shown('2026-12-26T14:59:00Z', '2026-12-26T15:00:00Z', server('Asia/Tokyo'))).toBe('Sat 23:59');
    expect(shown('2026-12-26T14:59:00Z', '2026-12-26T15:00:00Z', server('America/New_York'))).toBe('9:59');
  });

  test('is counted in calendar days over the change to summer time', () => {
    const amsterdam = server('Europe/Amsterdam');
    expect(shown('2026-03-28T23:30:00+01:00', '2026-03-29T00:00:00+01:00', amsterdam)).toBe('Sat 23:30');
    // The clock goes forward on 29 March: 7 calendar days, but less than 7 times 24 hours.
    expect(shown('2026-03-23T12:00:00+01:00', '2026-03-30T00:00:00+02:00', amsterdam)).toBe('23 Mar 12:00');
    expect(shown('2026-03-24T00:00:00+01:00', '2026-03-30T23:59:00+02:00', amsterdam)).toBe('Tue 0:00');
  });

  test('is counted in calendar days over the change back to winter time', () => {
    const amsterdam = server('Europe/Amsterdam');
    // 25 October has 25 hours: more than 24 hours apart and still the same day.
    expect(shown('2026-10-25T00:10:00+02:00', '2026-10-25T23:50:00+01:00', amsterdam)).toBe('0:10');
    expect(shown('2026-10-24T23:50:00+02:00', '2026-10-25T00:10:00+02:00', amsterdam)).toBe('Sat 23:50');
  });

  test('follows the language', () => {
    const dutch: HassLike = { locale: { language: 'nl', time_format: '24' } };
    expect(shown('2026-12-25T13:05:00', '2026-12-27T10:00:00', dutch)).toBe('vr 13:05');
  });
});

describe('times and numbers as Home Assistant writes them', () => {
  const EVENING = '2026-01-15T21:05:00';
  const time = (locale: NonNullable<HassLike['locale']>): string =>
    clockTime({ locale }, EVENING, Date.parse(EVENING)).replace(/\s/g, ' ');

  test('12 or 24 hours as set, with a numeric hour', () => {
    expect(time({ language: 'en-GB', time_format: '12' })).toBe('9:05 pm');
    expect(time({ language: 'en-US', time_format: '24' })).toBe('21:05');
  });

  test('left to the language', () => {
    expect(time({ language: 'en-US', time_format: 'language' })).toBe('9:05 PM');
    expect(time({ language: 'en-GB', time_format: 'language' })).toBe('21:05');
  });

  test('left to the system: 12 or 24 hours as the browser has them, whatever the language', () => {
    const twelve = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
    // A language that would decide otherwise than the browser.
    expect(time({ language: twelve ? 'en-GB' : 'en-US', time_format: 'system' })).toBe(twelve ? '9:05 pm' : '21:05');
  });

  test("in the server's time zone when the user chose it", () => {
    const iso = '2026-01-15T03:05:00Z';
    const hass: HassLike = {
      config: { time_zone: 'Asia/Tokyo' },
      locale: { language: 'en-GB', time_format: '24', time_zone: 'server' },
    };
    expect(clockTime(hass, iso, Date.parse(iso))).toBe('12:05');
  });

  test('number format "none" does not group digits', () => {
    expect(volume({ locale: { number_format: 'none' } }, 1234)).toBe('1234\xa0L');
    expect(volume({ locale: { language: 'en' } }, 1234)).toBe('1,234\xa0L');
  });
});
