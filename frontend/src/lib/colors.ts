// The colours of the card: water by its temperature, the warning colours of the shower minutes and the grey of the
// standing loss. The water colours are hex colours (#rrggbb); the blends are CSS colour mixes, so that the theme's
// variables work in them.
import type { WaterColors } from '../types';

/**
 * The temperatures in C of the water colours. They give the colours their meaning, so they are fixed. Up to `cold` the
 * water is pure cold colour; `lukewarm` is the card's own yellow between the cold and the medium colour.
 */
export const COLOR_STOPS = { cold: 15, lukewarm: 25, medium: 38, hot: 60 } as const;

/** How the lukewarm colour differs from the medium colour in OKLCH: lightness, chroma factor and hue in degrees. */
const LUKEWARM = { lightness: 0.089, chroma: 0.94, hue: 21.6 } as const;

const mix = (space: 'oklab' | 'srgb', color: string, share: number, other: string): string =>
  `color-mix(in ${space}, ${color} ${String(Math.round(share * 10) / 10)}%, ${other})`;

const linear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const encoded = (value: number): number => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);

/** A colour channel as two hex digits; a value outside sRGB is cut off. */
const channel = (value: number): string =>
  Math.round(255 * Math.min(1, Math.max(0, encoded(Math.max(0, value)))))
    .toString(16)
    .padStart(2, '0');

/**
 * The colour of lukewarm water: a yellow derived from the medium colour (#rrggbb) in OKLCH, so that it follows a colour
 * of the user. It is calculated here because a relative CSS colour needs a newer browser than the rest of the card.
 * The conversions between sRGB and OKLab are Bjorn Ottosson's (https://bottosson.github.io/posts/oklab/).
 */
export function lukewarmColor(medium: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => linear(parseInt(medium.slice(i, i + 2), 16) / 255));
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const middle = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * long + 0.793617785 * middle - 0.0040720468 * short;
  const greenRed = 1.9779984951 * long - 2.428592205 * middle + 0.4505937099 * short;
  const blueYellow = 0.0259040371 * long + 0.7827717662 * middle - 0.808675766 * short;

  const l = Math.min(1, lightness + LUKEWARM.lightness);
  const chroma = Math.hypot(greenRed, blueYellow) * LUKEWARM.chroma;
  const hue = Math.atan2(blueYellow, greenRed) + (LUKEWARM.hue * Math.PI) / 180;
  const x = chroma * Math.cos(hue);
  const y = chroma * Math.sin(hue);

  const long3 = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const middle3 = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const short3 = (l - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return (
    '#' +
    channel(4.0767416621 * long3 - 3.3077115913 * middle3 + 0.2309699292 * short3) +
    channel(-1.2684380046 * long3 + 2.6097574011 * middle3 - 0.3413193965 * short3) +
    channel(-0.0041960863 * long3 - 0.7034186147 * middle3 + 1.707614701 * short3)
  );
}

/**
 * The colour of water at a temperature in C: blended in OKLab from the cold colour through the lukewarm yellow and the
 * medium colour to the hot colour, and constant outside them.
 */
export function waterColor(celsius: number, colors: WaterColors): string {
  const stops = [
    [COLOR_STOPS.cold, colors.cold],
    [COLOR_STOPS.lukewarm, lukewarmColor(colors.medium)],
    [COLOR_STOPS.medium, colors.medium],
    [COLOR_STOPS.hot, colors.hot],
  ] as const;
  let [from, below] = stops[0] as readonly [number, string];
  for (const [to, above] of stops) {
    if (celsius === to) return above;
    if (celsius < to)
      return celsius < from ? below : mix('oklab', above, ((celsius - from) / (to - from)) * 100, below);
    [from, below] = [to, above];
  }
  return below;
}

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

/** The heater during heat recovery: the medium colour, dimmed with the secondary text colour. */
export const recoveryColor = (colors: WaterColors): string =>
  mix('oklab', colors.medium, 60, 'var(--secondary-text-color)');

/** The light tint of the heater's colour, for the warmth in the water. */
export const tint = (color: string): string => mix('oklab', color, 55, '#fff');
