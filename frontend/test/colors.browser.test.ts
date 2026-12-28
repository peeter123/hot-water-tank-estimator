// The colours in Chromium: the blends calculated in TypeScript are those of CSS `color-mix()`, and a browser without
// `color-mix()` still draws every part.
import { afterEach, describe, expect, test } from 'vitest';
import { mockTank, type MockState } from '../dev/mock-tank';
import { COLOR_STOPS, lukewarmColor, tint, waterColor, waterStops } from '../src/lib/colors';
import { DEFAULT_OPTIONS, type CardOptions, type WaterColors } from '../src/types';
import { cardStyles } from '../src/view/styles';
import { mount, type Mounted } from './mount';

const THEME: Record<string, string> = {
  '--card-background-color': '#ffffff',
  '--primary-text-color': '#212121',
  '--secondary-text-color': '#727272',
  '--secondary-background-color': '#e5e5e5',
  '--divider-color': '#e0e0e0',
  '--warning-color': '#ffa600',
  '--error-color': '#db4437',
};

const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

/** The red, green and blue that Chromium paints for a CSS colour. */
function painted(color: string): number[] {
  if (!context) throw new Error('no canvas');
  // A colour that the canvas cannot read leaves the one before.
  context.fillStyle = '#010203';
  context.fillStyle = color;
  if (context.fillStyle === '#010203') throw new Error(`not a colour: ${color}`);
  context.fillRect(0, 0, 1, 1);
  return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

const distance = (a: string, b: string): number => {
  const other = painted(b);
  return Math.max(...painted(a).map((channel, i) => Math.abs(channel - (other[i] ?? 0))));
};

/** The water's colour as a CSS colour mix, which the card used before it calculated the blends. */
function cssWaterColor(celsius: number, colors: WaterColors): string {
  const stops: [number, string][] = [
    [COLOR_STOPS.cold, colors.cold],
    [COLOR_STOPS.lukewarm, lukewarmColor(colors.medium)],
    [COLOR_STOPS.medium, colors.medium],
    [COLOR_STOPS.hot, colors.hot],
  ];
  let [from, below] = [COLOR_STOPS.cold as number, colors.cold];
  for (const [to, above] of stops) {
    if (celsius === to) return above;
    if (celsius < to) {
      const share = Math.round(((celsius - from) / (to - from)) * 1000) / 10;
      return celsius < from ? below : `color-mix(in oklab, ${above} ${String(share)}%, ${below})`;
    }
    [from, below] = [to, above];
  }
  return below;
}

describe('the blends are those of color-mix(in oklab), within 1 per channel', () => {
  test.each<[string, WaterColors]>([
    ['the default colours', DEFAULT_OPTIONS.colors],
    ['an own medium colour', { ...DEFAULT_OPTIONS.colors, medium: '#8e24aa' }],
    ['three own colours', { cold: '#00ff00', medium: '#0000ff', hot: '#ff00ff' }],
    ['black and white', { cold: '#000000', medium: '#ffffff', hot: '#000000' }],
    ['the primaries', { cold: '#ff0000', medium: '#00ff00', hot: '#0000ff' }],
  ])('%s, from 10 to 65 C and in the tint of the warmth', (_name, colors) => {
    let largest = 0;
    for (let tenths = 100; tenths <= 650; tenths++) {
      const celsius = tenths / 10;
      const css = cssWaterColor(celsius, colors);
      largest = Math.max(
        largest,
        distance(waterColor(celsius, colors), css),
        distance(tint(celsius, colors), `color-mix(in oklab, ${css} 55%, #fff)`),
      );
    }
    expect(largest).toBeLessThanOrEqual(1);
  });
});

/** The colours of the rows of a tall rectangle with a vertical gradient of these stops. */
async function gradient(stops: { offset: number; color: string }[]): Promise<Uint8ClampedArray> {
  const height = 800;
  const list = stops.map(({ offset, color }) => `<stop offset="${String(offset)}" stop-color="${color}"/>`).join('');
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="${String(height)}">` +
      `<linearGradient id="g" x1="0" x2="0" y1="0" y2="1">${list}</linearGradient>` +
      `<rect width="1" height="${String(height)}" fill="url(#g)"/></svg>`,
  )}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1, height];
  const drawing = canvas.getContext('2d', { willReadFrequently: true });
  if (!drawing) throw new Error('no canvas');
  drawing.drawImage(image, 0, 0);
  return drawing.getImageData(0, 0, 1, height).data;
}

test.each<[string, Partial<MockState>]>([
  ['just charged', { f: 0 }],
  ['half used', {}],
  ['almost empty', { f: 0.82 }],
  ['heat below the hot layer', { heatBelow: 3 }],
])("the water's gradient looks as one of CSS colour mixes: %s", async (_name, state) => {
  const { colors } = DEFAULT_OPTIONS;
  const { profile } = mockTank(state).layers;
  const css = profile.map((value, i) => ({ offset: i / (profile.length - 1), color: cssWaterColor(value, colors) }));
  const [before, after] = await Promise.all([gradient(css), gradient(waterStops(profile, colors))]);
  expect(Math.max(...before.map((channel, i) => Math.abs(channel - (after[i] ?? 0))))).toBeLessThanOrEqual(3);
});

async function card(state: Partial<MockState>, options: Partial<CardOptions> = {}): Promise<Mounted> {
  const column = document.createElement('div');
  column.style.cssText = `width:460px;${Object.entries(THEME)
    .map(([name, value]) => `${name}:${value}`)
    .join(';')}`;
  document.body.append(column);
  return mount(mockTank(state), options, undefined, column);
}

/** Gives the card the styles of a browser that does not know `color-mix()`. */
function withoutColorMix(mounted: Mounted): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(cardStyles.cssText.replaceAll('color-mix(', 'unknown-mix('));
  mounted.root.adoptedStyleSheets = [sheet];
}

const style = (element: Element): CSSStyleDeclaration => getComputedStyle(element);

const STATES: [string, Partial<MockState>, Partial<CardOptions>][] = [
  ['idle', {}, {}],
  ['a heating run', { run: 12, flow: 50, return: 42 }, { heating_effect: 'patches' }],
  ['a heating run with an element', { run: 12 }, { heater: 'element', heating_effect: 'halo' }],
  ['heat recovery', { recovering: true, heatBelow: 3 }, {}],
  ['the compact layout', { showerRunning: true }, { layout: 'compact' }],
];

describe('a browser without color-mix()', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  test.each(STATES)('shows no black or missing part: %s', async (_name, state, options) => {
    const mounted = await card(state, options);
    withoutColorMix(mounted);
    const drawn = mounted.all('*:not(style)');
    const attributes = drawn.flatMap((element) => [...element.attributes].map((attribute) => attribute.value));
    expect(attributes.filter((value) => value.includes('color-mix'))).toEqual([]);
    const missing = ['', 'none', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0)'];
    for (const element of mounted.all('svg [stroke]')) expect(missing).not.toContain(style(element).stroke);
    for (const element of mounted.all('svg [fill]')) expect(missing).not.toContain(style(element).fill);
    for (const element of mounted.all('svg stop')) expect(missing).not.toContain(style(element).stopColor);
    for (const element of mounted.all('.segment, .legend i')) {
      expect(missing).not.toContain(style(element).backgroundColor);
    }
  });

  test('a mix with a theme colour is a plain theme colour', async () => {
    const idle = await card({ loss: 4 });
    withoutColorMix(idle);
    expect(style(idle.one('.heater .wire')).stroke).toBe('rgb(114, 114, 114)');
    expect(style(idle.one('.segment.loss')).backgroundColor).toBe('rgb(114, 114, 114)');
    expect(style(idle.one('.bar')).borderTopColor).toBe('rgb(224, 224, 224)');

    const recovery = await card({ recovering: true });
    withoutColorMix(recovery);
    expect(style(recovery.one('.heater .wire')).stroke).toBe('rgb(255, 166, 0)');

    for (const [state, low, color] of [
      [{}, 32, 'rgb(255, 166, 0)'],
      [{ f: 0.7 }, 60, 'rgb(219, 68, 55)'],
      [{}, 0, 'rgb(33, 33, 33)'],
    ] as const) {
      const minutes = await card(state, { low_minutes: low });
      withoutColorMix(minutes);
      expect(style(minutes.one('.big')).color).toBe(color);
    }
  });

  test('with color-mix() the mixes are used', async () => {
    const idle = await card({ loss: 4 });
    const grey = 'color-mix(in srgb, #727272 65%, #e5e5e5)';
    expect(distance(style(idle.one('.heater .wire')).stroke, grey)).toBe(0);
    const loss = 'color-mix(in srgb, #727272 45%, #e5e5e5)';
    expect(distance(style(idle.one('.segment.loss')).backgroundColor, loss)).toBe(0);

    const recovery = await card({ recovering: true }, { colors: { ...DEFAULT_OPTIONS.colors, medium: '#8e24aa' } });
    const dim = 'color-mix(in oklab, #8e24aa 60%, #727272)';
    expect(distance(style(recovery.one('.heater .wire')).stroke, dim)).toBe(0);
  });
});
