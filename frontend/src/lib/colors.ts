// The colours of the card: water by its temperature, the warning colours of the shower minutes and the grey of the
// standing loss. The water colours are hex colours (#rrggbb), and their blends are calculated here, so that the drawing
// needs no `color-mix()`. The mixes with theme variables are CSS colour mixes, because the theme's colours are not known
// here; the styles (view/styles.ts) use them where the browser has `color-mix()`, and a plain theme colour otherwise.
import type { WaterColors } from '../types';

/**
 * The temperatures in C of the water colours. They give the colours their meaning, so they are fixed. Up to `cold` the
 * water is pure cold colour; `lukewarm` is the card's own yellow between the cold and the medium colour.
 */
export const COLOR_STOPS = { cold: 15, lukewarm: 25, medium: 38, hot: 60 } as const;

/** How the lukewarm colour differs from the medium colour in OKLCH: lightness, chroma factor and hue in degrees. */
const LUKEWARM = { lightness: 0.089, chroma: 0.94, hue: 21.6 } as const;

type Triple = readonly [number, number, number];

const linear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const encoded = (value: number): number => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);

/** A colour channel as two hex digits; a value outside sRGB is cut off. */
const channel = (value: number): string =>
  Math.round(255 * Math.min(1, Math.max(0, encoded(Math.max(0, value)))))
    .toString(16)
    .padStart(2, '0');

// The conversions between sRGB and OKLab are Bjorn Ottosson's (https://bottosson.github.io/posts/oklab/).

/** The lightness, green-red and blue-yellow of a hex colour in OKLab. */
function toOklab(color: string): Triple {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => linear(parseInt(color.slice(i, i + 2), 16) / 255));
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const middle = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * long + 0.793617785 * middle - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * middle + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * middle - 0.808675766 * short,
  ];
}

/** The hex colour of an OKLab colour. */
function fromOklab([l, x, y]: Triple): string {
  const long = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const middle = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const short = (l - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return (
    '#' +
    channel(4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short) +
    channel(-1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short) +
    channel(-0.0041960863 * long - 0.7034186147 * middle + 1.707614701 * short)
  );
}

/** The blend of two colours in OKLab, as CSS `color-mix(in oklab, ...)`: `share` (0-1) of the first one. */
function blend([l, a, b]: Triple, share: number, [otherL, otherA, otherB]: Triple): Triple {
  const at = (from: number, to: number): number => from + (to - from) * share;
  return [at(otherL, l), at(otherA, a), at(otherB, b)];
}

/**
 * The colour of lukewarm water: a yellow derived from the medium colour (#rrggbb) in OKLCH, so that it follows a colour
 * of the user. It is calculated here because a relative CSS colour needs a newer browser than the rest of the card.
 */
export function lukewarmColor(medium: string): string {
  const [lightness, greenRed, blueYellow] = toOklab(medium);
  const l = Math.min(1, lightness + LUKEWARM.lightness);
  const chroma = Math.hypot(greenRed, blueYellow) * LUKEWARM.chroma;
  const hue = Math.atan2(blueYellow, greenRed) + (LUKEWARM.hue * Math.PI) / 180;
  return fromOklab([l, chroma * Math.cos(hue), chroma * Math.sin(hue)]);
}

/**
 * Water at a temperature in C: blended in OKLab from the cold colour through the lukewarm yellow and the medium colour
 * to the hot colour, and constant outside them. It is one of those colours as it is, or a blend of two in OKLab.
 */
function water(celsius: number, colors: WaterColors): string | Triple {
  const stops = [
    [COLOR_STOPS.cold, colors.cold],
    [COLOR_STOPS.lukewarm, lukewarmColor(colors.medium)],
    [COLOR_STOPS.medium, colors.medium],
    [COLOR_STOPS.hot, colors.hot],
  ] as const;
  let [from, below] = stops[0] as readonly [number, string];
  for (const [to, above] of stops) {
    if (celsius === to) return above;
    if (celsius < to) {
      return celsius < from ? below : blend(toOklab(above), (celsius - from) / (to - from), toOklab(below));
    }
    [from, below] = [to, above];
  }
  return below;
}

/** The colour of water at a temperature in C. */
export function waterColor(celsius: number, colors: WaterColors): string {
  const color = water(celsius, colors);
  return typeof color === 'string' ? color : fromOklab(color);
}

export interface GradientStop {
  offset: number;
  color: string;
}

/** The red, green and blue of a hex colour, 0-255. */
const channels = (color: string): number[] => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

/**
 * The stops that a step of a gradient in sRGB needs in between to follow the OKLab blend from one colour to the other:
 * a step is halved while the colour at its middle is more than 1 per channel off, at most `halvings` times.
 */
function between(from: Triple, to: Triple, start: number, end: number, halvings: number): GradientStop[] {
  const middle = blend(to, 0.5, from);
  const offset = (start + end) / 2;
  const color = fromOklab(middle);
  const last = channels(fromOklab(to));
  const straight = channels(fromOklab(from)).map((channel, i) => (channel + (last[i] ?? 0)) / 2);
  const off = Math.max(...channels(color).map((channel, i) => Math.abs(channel - (straight[i] ?? 0))));
  if (halvings === 0 || off <= 1) return [];
  return [
    ...between(from, middle, start, offset, halvings - 1),
    { offset, color },
    ...between(middle, to, offset, end, halvings - 1),
  ];
}

/**
 * The stops of the water's gradient for temperatures in C at even heights, at offsets 0-1. A gradient between hex
 * colours blends in sRGB, so its steps get stops in between where that differs from the blend in OKLab of a gradient
 * with CSS colour mixes.
 */
export function waterStops(temperatures: readonly number[], colors: WaterColors): GradientStop[] {
  const last = temperatures.length - 1;
  const samples = temperatures.map((celsius) => water(celsius, colors));
  // As in a CSS gradient, one blended colour makes every step a blend in OKLab; hex colours alone blend in sRGB.
  const blended = samples.some((sample) => typeof sample !== 'string');
  const lab = (sample: string | Triple): Triple => (typeof sample === 'string' ? toOklab(sample) : sample);
  return samples.flatMap((here, i) => {
    const stop = { offset: i / last, color: typeof here === 'string' ? here : fromOklab(here) };
    const next = samples[i + 1];
    if (!blended || next === undefined) return [stop];
    return [stop, ...between(lab(here), lab(next), stop.offset, (i + 1) / last, 6)];
  });
}

/**
 * The light tint of the colour of water at a temperature in C, for the warmth in the water. It blends the water's colour
 * before that is cut off at the limits of sRGB or rounded, as a nested CSS colour mix does.
 */
export function tint(celsius: number, colors: WaterColors): string {
  const color = water(celsius, colors);
  return fromOklab(blend(typeof color === 'string' ? toOklab(color) : color, 0.55, toOklab('#ffffff')));
}

const mix = (space: 'oklab' | 'srgb', color: string, share: number, other: string): string =>
  `color-mix(in ${space}, ${color} ${String(share)}%, ${other})`;

/**
 * The share in % of the theme's warning and error colour in the colour of the shower minutes; the rest is the theme's
 * text colour, for a contrast of at least 4.5 to 1 in the light and the dark theme.
 */
export const WARNING_SHARE = 56;
export const ALARM_SHARE = 80;

export const WARNING_COLOR = mix('srgb', 'var(--warning-color, #ffa600)', WARNING_SHARE, 'var(--primary-text-color)');
export const ALARM_COLOR = mix('srgb', 'var(--error-color, #db4437)', ALARM_SHARE, 'var(--primary-text-color)');

/** The grey of the standing loss: heat that leaves through the tank's wall. */
export const LOSS_COLOR = mix('srgb', 'var(--secondary-text-color)', 45, 'var(--secondary-background-color)');

/** The idle heater's grey. */
export const IDLE_COLOR = mix('srgb', 'var(--secondary-text-color)', 65, 'var(--secondary-background-color)');

/** The heater during heat recovery: the medium colour (`--hwt-medium`), dimmed with the secondary text colour. */
export const RECOVERY_COLOR = mix('oklab', 'var(--hwt-medium)', 60, 'var(--secondary-text-color)');
