/// <reference types="@vitest/browser-playwright" />
// Positions, motion and fit, in Chromium.
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { mockTank } from '../dev/mock-tank';
import { message, STATES } from '../dev/states';
import { ALARM_SHARE, WARNING_SHARE } from '../src/lib/colors';
import { INNER_BOTTOM, INNER_TOP, TANK, yOfHeight } from '../src/lib/geometry';
import type { CardMessage, CardOptions, TankMessage } from '../src/types';
import { METRIC, mount, US, type Mounted } from './mount';

const RUN = { run: 12, flow: 50, return: 42 } as const;
const THEME =
  '--card-background-color:#fff;--primary-text-color:#212121;--secondary-text-color:#727272;' +
  '--secondary-background-color:#e5e5e5;--divider-color:#e0e0e0;--warning-color:#ffa600;--error-color:#db4437';

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

beforeAll(async () => {
  await page.viewport(800, 900);
});

afterEach(async () => {
  document.body.replaceChildren();
  await motion('no-preference');
});

async function motion(value: 'reduce' | 'no-preference'): Promise<void> {
  await cdp().send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
}

async function card(
  data: CardMessage,
  options: Partial<CardOptions> = {},
  width = 460,
  hass = METRIC,
): Promise<Mounted> {
  const column = document.createElement('div');
  column.style.cssText = `width:${String(width)}px;font-family:Roboto,sans-serif;${THEME}`;
  document.body.append(column);
  return mount(data, options, hass, column);
}

const box = (element: Element): Box => element.getBoundingClientRect();
const centreY = (b: Box): number => (b.top + b.bottom) / 2;
const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
/** The box of a drawn path with its stroke, in pixels. */
function stroked(path: SVGGraphicsElement): Box {
  const b = box(path);
  const half = (Number(path.getAttribute('stroke-width') ?? 0) * (path.getScreenCTM()?.a ?? 1)) / 2;
  return { left: b.left - half, right: b.right + half, top: b.top - half, bottom: b.bottom + half };
}

/** The height of a screen position in the tank, 0 at the inside of the bottom and 1 at the inside of the top. */
function heightAt(mounted: Mounted, y: number): number {
  const svg = mounted.one<SVGSVGElement>('.drawing svg');
  const inverse = svg.getScreenCTM()?.inverse();
  const point = new DOMPoint(0, y).matrixTransform(inverse);
  return (INNER_BOTTOM - point.y) / (INNER_BOTTOM - INNER_TOP);
}

test('the name is visible in a browser', () => {
  const element = document.createElement('hot-water-tank-card');
  document.body.append(element);
  return element.updateComplete.then(() => {
    expect(element.shadowRoot?.querySelector('.name')?.getBoundingClientRect().height).toBeGreaterThan(0);
  });
});

/** The colour drawn at a height of the tank, right of its axis, as red, green and blue. */
async function drawn(mounted: Mounted, height: number): Promise<number[]> {
  const svg = mounted.one<SVGSVGElement>('.drawing svg');
  const data = await page.screenshot({ element: svg, save: false });
  const image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.width, image.height];
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  context.drawImage(image, 0, 0);
  const place = svg.getBoundingClientRect();
  const point = new DOMPoint(TANK.centre + 35, yOfHeight(height)).matrixTransform(svg.getScreenCTM() ?? undefined);
  const scale = image.width / place.width;
  const pixel = context.getImageData((point.x - place.left) * scale, (point.y - place.top) * scale, 1, 1).data;
  return [...pixel.slice(0, 3)];
}

describe('the drawn water', () => {
  test('is hot at the top, cold at the bottom and between the two in the thermocline', async () => {
    // With 10 C and 60 C the ends have exactly the cold and the hot colour.
    const mounted = await card(mockTank({ cold: 10, charged: 60 }));
    const near = (actual: number[], expected: number[]): void => {
      expected.forEach((value, i) => {
        expect(Math.abs((actual[i] ?? 0) - value)).toBeLessThan(6);
      });
    };
    near(await drawn(mounted, 0.9), [219, 68, 55]);
    near(await drawn(mounted, 0.75), [219, 68, 55]);
    near(await drawn(mounted, 0.08), [3, 155, 229]);
    const [red = 0, , blue = 0] = await drawn(mounted, 0.55);
    expect(red).toBeGreaterThan(100);
    expect(blue).toBeLessThan(200);
    expect(blue).toBeGreaterThan(30);
  });
});

describe('positions', () => {
  test.each([300, 460, 600])(
    "there is a gap between the sensor's label and its marker line at %s px",
    async (width) => {
      const mounted = await card(mockTank(), {}, width, US);
      const gap = stroked(mounted.one<SVGPathElement>('.marker path')).left - box(mounted.one('.label.sensor b')).right;
      expect(gap).toBeGreaterThanOrEqual(4);
      expect(gap).toBeLessThan(10);
    },
  );

  test('Sensor reading: the marker and its value at 58 % of the height', async () => {
    const mounted = await card(mockTank());
    expect(heightAt(mounted, centreY(box(mounted.one('.marker circle'))))).toBeCloseTo(0.58, 2);
    expect(Math.abs(heightAt(mounted, centreY(box(mounted.one('.label.sensor b')))) - 0.58)).toBeLessThan(0.02);
  });

  test.each([0.8, 0.2])('Sensor high or low in the tank (%s): the labels do not overlap', async (sensorHeight) => {
    for (const width of [300, 460, 600]) {
      const mounted = await card(mockTank({ sensorHeight }), {}, width);
      const [top, sensor, bottom] = ['.label.top', '.label.sensor', '.label.bottom'].map((name) =>
        box(mounted.one(name)),
      ) as [Box, Box, Box];
      const marker = centreY(box(mounted.one('.marker circle')));
      expect(Math.abs(centreY(box(mounted.one('.label.sensor b'))) - marker)).toBeLessThan(3);
      expect(overlap(top, sensor) || overlap(bottom, sensor) || overlap(top, bottom)).toBe(false);
      expect(top.bottom).toBeLessThanOrEqual(sensor.top + 0.5);
      expect(bottom.top).toBeGreaterThanOrEqual(sensor.bottom - 0.5);
    }
  });

  test.each(['coil', 'element'] as const)(
    'Sensor at the height of the heater: the marker does not touch the %s or its glow',
    async (heater) => {
      for (const usable of [0.95, 0.85, 0.65]) {
        const mounted = await card(mockTank(RUN), { heater });
        for (let sensor = 20; sensor <= 80; sensor += 2) {
          await mounted.update(mockTank({ ...RUN, usable, sensorHeight: sensor / 100 }));
          const dot = stroked(mounted.one<SVGCircleElement>('.marker circle'));
          const scale = mounted.one<SVGSVGElement>('.drawing svg').getScreenCTM()?.a ?? 1;
          const grown = { ...dot, right: dot.right + 1.25 * scale };
          for (const path of mounted.all<SVGPathElement>('.heater > path, .heater .glow path')) {
            expect(overlap(grown, stroked(path))).toBe(false);
          }
        }
      }
    },
  );

  test('the lowest part of the heater is just above the unusable water', async () => {
    for (const heater of ['coil', 'element'] as const) {
      const mounted = await card(mockTank(), { heater });
      const wire = stroked(mounted.one<SVGPathElement>('.heater .wire'));
      expect(heightAt(mounted, wire.bottom)).toBeCloseTo(0.15, 2);
    }
  });

  test('Water pipes: straight pipes on the axis, with the tank centred between them', async () => {
    const mounted = await card(mockTank());
    const tank = box(mounted.one('.outer'));
    for (const name of ['.pipe.outlet', '.pipe.inlet', '.arrow']) {
      const pipe = box(mounted.one(name));
      expect((pipe.left + pipe.right) / 2).toBeCloseTo((tank.left + tank.right) / 2, 0);
    }
    expect(box(mounted.one('.arrow')).top).toBeLessThan(tank.top);
    expect(box(mounted.one('.pipe.inlet')).bottom).toBeGreaterThan(tank.bottom);
  });

  test('Start of a run: a wave ends its rise at the top of the warmed zone', async () => {
    const mounted = await card(mockTank({ f: 0.7, ...RUN, run: 1 }));
    const wave = mounted.one('.wave');
    const animation = wave.getAnimations()[0];
    if (!animation) throw new Error('the wave does not move');
    animation.pause();
    animation.currentTime = 3599;
    const end = Number(mounted.one('.effect').getAttribute('data-end'));
    expect(Math.abs(heightAt(mounted, box(wave).top) - end)).toBeLessThanOrEqual(0.02);
  });

  test('the tank is proportioned as designed: 126 wide, 268 high, straight pipes about 34 outside', async () => {
    const mounted = await card(mockTank());
    const tank = box(mounted.one('.outer'));
    expect((tank.bottom - tank.top) / (tank.right - tank.left)).toBeCloseTo(268 / TANK.width, 1);
    const scale = mounted.one<SVGSVGElement>('.drawing svg').getScreenCTM()?.a ?? 1;
    expect((box(mounted.one('.pipe.inlet')).bottom - tank.bottom) / scale).toBeCloseTo(34, 0);
  });
});

/** The names of what moves in a card. */
function moving(mounted: Mounted): string[] {
  return mounted
    .all('svg *')
    .filter((element) => element.getAnimations().length > 0)
    .map((element) => element.getAttribute('class') ?? element.tagName);
}

const shown = (mounted: Mounted, selector: string): number =>
  mounted.all(selector).filter((element) => getComputedStyle(element).display !== 'none').length;

describe('the ends of the heater', () => {
  test.each([
    ['idle', {}],
    ['heating', RUN],
    ['heat recovery', { recovering: true }],
  ])("the coil's pipes are cut straight, with their glow and edge (%s)", async (_name, state) => {
    const mounted = await card(mockTank(state));
    const paths = mounted.all<SVGPathElement>('.heater.coil path');
    expect(paths.length).toBeGreaterThan(1);
    for (const path of paths) {
      expect(getComputedStyle(path).strokeLinecap).toBe('butt');
      expect(getComputedStyle(path).strokeLinejoin).toBe('round');
    }
  });

  test.each(['coil', 'element'] as const)(
    'during heat recovery the dimmed %s has an opaque light edge of 2 units on each side',
    async (heater) => {
      const mounted = await card(mockTank({ recovering: true }), { heater });
      const [edge, wire] = [mounted.one('.heater .edge'), mounted.one('.heater .wire')];
      expect(getComputedStyle(edge).stroke).toBe('rgb(255, 255, 255)');
      expect(edge.getAttribute('opacity')).toBe('1');
      expect(Number(edge.getAttribute('stroke-width')) - Number(wire.getAttribute('stroke-width'))).toBe(4);
    },
  );

  test('no glow reaches past the end of a pipe', async () => {
    const mounted = await card(mockTank(RUN), { heating_effect: 'none' });
    const svg = mounted.one<SVGSVGElement>('.drawing svg');
    const glow = mounted.one<SVGPathElement>('.heater .halo-outer');
    const end = glow.getPointAtLength(0);
    const at = (x: number): boolean => glow.isPointInStroke(new DOMPoint(x, end.y + 6));
    // 6 units beside the centre line is inside the outer glow, up to the pipe's end and not beyond it.
    expect([at(end.x - 1), at(end.x + 1)]).toEqual([true, false]);
    expect(svg.contains(glow)).toBe(true);
  });
});

describe('motion', () => {
  test('Flow through the coil: the dashes move along the path, in at the top', async () => {
    const mounted = await card(mockTank(RUN));
    const run = mounted.one('.heater .run');
    const [animation] = run.getAnimations();
    if (!animation) throw new Error('the coil has no flow');
    animation.pause();
    animation.currentTime = 800;
    // The path starts at the top entry; a falling offset moves the dashes towards its end.
    expect(parseFloat(getComputedStyle(run).strokeDashoffset)).toBeLessThan(0);
  });

  test('the dashes in the pipes are light in the dark theme too', async () => {
    const mounted = await card(mockTank({ showerRunning: true }));
    const column = mounted.card.parentElement;
    column?.style.setProperty('--card-background-color', '#1c1c1c');
    expect(getComputedStyle(mounted.one('.flow')).stroke).toBe('rgb(255, 255, 255)');
  });

  test('animations change only position and opacity', async () => {
    for (const heating_effect of ['waves', 'patches', 'halo'] as const) {
      const mounted = await card(mockTank({ ...RUN, showerRunning: true }), { heating_effect });
      const properties = mounted
        .all('svg *')
        .flatMap((element) => element.getAnimations())
        .flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .flatMap((frame) => Object.keys(frame));
      const allowed = ['offset', 'easing', 'composite', 'computedOffset', 'opacity', 'transform', 'strokeDashoffset'];
      expect(properties.filter((name) => !allowed.includes(name))).toEqual([]);
      expect(properties.length).toBeGreaterThan(0);
    }
  });

  test('Reduced motion: the coil or the element is lit without moving', async () => {
    await motion('reduce');
    for (const heater of ['coil', 'element'] as const) {
      const mounted = await card(mockTank({ ...RUN, showerRunning: true }), { heater });
      expect(mounted.one('.heater').getAttribute('data-state')).toBe('heating');
      expect(shown(mounted, '.heater .glow')).toBe(1);
      expect(shown(mounted, '.flow')).toBe(2);
      expect(moving(mounted)).toEqual([]);
    }
  });

  test('Reduced motion for the effect: no waves or patches, and the halo without a pulse', async () => {
    await motion('reduce');
    const waves = await card(mockTank(RUN));
    const patches = await card(mockTank(RUN), { heating_effect: 'patches' });
    const halo = await card(mockTank(RUN), { heating_effect: 'halo' });
    expect(shown(waves, '.wave')).toBe(0);
    expect(shown(patches, '.patch')).toBe(0);
    expect(shown(halo, '.aura')).toBe(1);
    expect(getComputedStyle(halo.one('.aura')).opacity).toBe('0.4');
    for (const mounted of [waves, patches, halo]) expect(moving(mounted)).toEqual([]);
  });

  test('without that setting they move', async () => {
    const mounted = await card(mockTank({ ...RUN, showerRunning: true }));
    expect(moving(mounted)).toEqual(expect.arrayContaining(['flow', 'glow', 'wave', 'run']));
  });
});

describe('Low hot water warning', () => {
  const channels = (color: string): number[] => {
    const numbers = color.match(/[\d.]+/g)?.map(Number) ?? [];
    return color.startsWith('color(') ? numbers.map((value) => value * 255) : numbers;
  };

  test.each([
    [9, [255, 166, 0], WARNING_SHARE],
    [4, [219, 68, 55], ALARM_SHARE],
  ])('%s minutes: the theme colour mixed with the text colour', async (minutes, theme, share) => {
    const mounted = await card({ ...mockTank(), shower_minutes: minutes });
    const color = channels(getComputedStyle(mounted.one('.big')).color);
    theme.forEach((value, i) => {
      expect(color[i]).toBeCloseTo((value * share) / 100 + (33 * (100 - share)) / 100, 0);
    });
  });
});

/** Everything that holds text or an icon, and the drawing of the tank itself. */
function parts(mounted: Mounted): { name: string; box: Box }[] {
  const selector =
    '.label b, .label span, .coil-temperature, .row ha-icon, .row b, .big, .row .content > span, ' +
    '.row.status > div, .title > span, .legend > div, .bar, .reason, .outer, .arrow';
  return mounted.all(selector).map((element) => ({
    name: `${element.tagName}.${element.getAttribute('class') ?? ''} ${element.textContent.trim()}`,
    box: box(element),
  }));
}

function expectFit(mounted: Mounted, context: string): void {
  const frame = box(mounted.one('ha-card'));
  const found = parts(mounted);
  for (const [i, part] of found.entries()) {
    const inside =
      part.box.left >= frame.left &&
      part.box.right <= frame.right &&
      part.box.top >= frame.top &&
      part.box.bottom <= frame.bottom;
    expect(inside, `${context}: ${part.name} is cut off`).toBe(true);
    for (const other of found.slice(i + 1)) {
      expect(overlap(part.box, other.box), `${context}: ${part.name} overlaps ${other.name}`).toBe(false);
    }
  }
  for (const element of mounted.all('.card, .body, .tank, .info, .row > div, .row .content, .title, .legend')) {
    expect(element.scrollWidth, `${context}: ${element.className} is wider than its place`).toBeLessThanOrEqual(
      element.clientWidth + 1,
    );
  }
  // The coil and its pipes stay clear of the temperatures beside them.
  for (const label of mounted.all('.coil-temperature')) {
    for (const path of mounted.all<SVGPathElement>('.heater > path, .heater .glow path')) {
      expect(overlap(box(label), stroked(path)), `${context}: the coil overlaps ${label.className}`).toBe(false);
    }
  }
}

describe.each([300, 400, 600])('nothing overlaps or is cut off at %s px', (width) => {
  test.each(['coil', 'element'] as const)('every state, with the %s', async (heater) => {
    for (const pipes of ['straight', 'bent'] as const) {
      for (const state of STATES) {
        const mounted = await card(message(state), { heater, pipes }, width);
        expectFit(mounted, `${state}, ${pipes}`);
        mounted.card.parentElement?.remove();
      }
    }
  });

  test.each([30, 24 * 20])('a start time %s hours ago, with its day', async (hours) => {
    const since = new Date(Date.now() - hours * 3_600_000).toISOString();
    expectFit(await card(mockTank({ since }), {}, width), `since ${String(hours)} hours`);
  });

  test('the longest texts: all status texts at once, US units and each sensor height', async () => {
    const data: TankMessage = {
      ...mockTank({ ...RUN, showerRunning: true, heatBelow: 30, showers: 40, since: '2026-01-15T13:05:00' }),
      shower_minutes: 188,
      minutes_low: 152,
      minutes_high: 228,
      shower_litres: 1234,
    };
    for (const hass of [METRIC, US]) {
      for (const sensorHeight of [0.2, 0.58, 0.8]) {
        for (const pipes of ['straight', 'bent'] as const) {
          const mounted = await card(
            { ...data, layers: { ...data.layers, sensor: sensorHeight } },
            { pipes },
            width,
            hass,
          );
          expectFit(mounted, `${String(sensorHeight)}, ${pipes}, ${hass.config?.unit_system?.temperature ?? ''}`);
          mounted.card.parentElement?.remove();
        }
      }
    }
  });
});

describe('the range of the minutes', () => {
  test.each([300, 460])('lies between the number and "Shower Left" at %s px', async (width) => {
    const mounted = await card(mockTank(), {}, width);
    const [big, range, label] = mounted.all('.minutes .content > *').map(box) as [Box, Box, Box];
    expect(range.top).toBeGreaterThanOrEqual(big.bottom - 0.5);
    expect(label.top).toBeGreaterThanOrEqual(range.bottom - 0.5);
  });
});

describe('the bar', () => {
  test('its parts are set apart in the colour of the card, without changing their widths', async () => {
    // Charged to 40 C, "left" and "showers" have nearly the same colour.
    const mounted = await card(mockTank({ charged: 40, sensor: 39 }));
    const segments = mounted.all('.segment');
    expect(getComputedStyle(segments[0] as Element).boxShadow).toBe('none');
    for (const segment of segments.slice(1)) {
      expect(getComputedStyle(segment).boxShadow).toBe('rgb(255, 255, 255) 2px 0px 0px 0px inset');
    }
    const total = segments.reduce((sum, segment) => sum + box(segment).right - box(segment).left, 0);
    expect(total).toBeCloseTo(mounted.one('.bar').clientWidth, 0);
  });
});

test("the words before the coil's temperatures take no room", async () => {
  const mounted = await card(mockTank(RUN));
  for (const hidden of mounted.all('.coil-temperature .hidden')) {
    expect(box(hidden).right - box(hidden).left).toBeLessThanOrEqual(1);
  }
});
