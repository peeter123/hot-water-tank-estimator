// The drawing of the tank: a flat cutaway with its pipes, water, heating effect, heater and sensor marker. It has no
// text; the temperatures are HTML beside it. An animation changes only position and opacity.
import { svg, type SVGTemplateResult } from 'lit';
import { COLOR_STOPS, tint, waterColor, waterStops } from '../lib/colors';
import {
  heaterShape,
  INNER_BOTTOM,
  INNER_PATH,
  INNER_TOP,
  MARKER,
  OUTER_PATH,
  PIPE_WIDTH,
  pipeShapes,
  RIGHT,
  viewBox,
  warmedRise,
  yOfHeight,
  type HeaterShape,
} from '../lib/geometry';
import { heaterState, showerFlows, type HeaterState } from '../lib/state';
import type { CardOptions, Pipes, TankData } from '../types';

/** The stops of the coil's gradient, from the flow temperature at its top to the return temperature at its bottom. */
const COIL_STOPS = [0, 0.25, 0.5, 0.75, 1];

export const coilHasTemperatures = (data: TankData, options: CardOptions): boolean =>
  data.heating && options.heater === 'coil' && data.flow !== null && data.return !== null;

function pipes(shape: Pipes, hot: string, cold: string, flowing: boolean): SVGTemplateResult {
  const { outlet, inlet, arrow } = pipeShapes(shape);
  return svg`<g class="pipes">
    <path class="pipe outlet" d=${outlet} stroke=${hot} stroke-width=${PIPE_WIDTH} />
    <path class="arrow" d=${arrow} fill=${hot} />
    <path class="pipe inlet" d=${inlet} stroke=${cold} stroke-width=${PIPE_WIDTH} />
    ${flowing ? [outlet, inlet].map((d) => svg`<path class="flow" d=${d} />`) : ''}
  </g>`;
}

const wall = (): SVGTemplateResult => svg`<path class="outer" d=${OUTER_PATH} />`;

/** The stroke of the heater's path, in one colour and width. */
function stroke(shape: HeaterShape, name: string, color: string, width: number, opacity = 1): SVGTemplateResult {
  return svg`<path class=${name} d=${shape.path} stroke=${color} stroke-width=${width} opacity=${opacity} />`;
}

/** The connection box of an element, on the outside of the tank. */
function box(shape: HeaterShape): SVGTemplateResult {
  return svg`<g class="box">
    <rect x=${RIGHT - 1} y=${shape.bottom - 16} width="22" height="32" rx="4" />
    <path d="M${RIGHT + 21} ${shape.bottom}h14" />
  </g>`;
}

function heater(state: HeaterState, shape: HeaterShape, color: string, options: CardOptions): SVGTemplateResult {
  const { width } = shape;
  const coil = options.heater === 'coil';
  let wire: SVGTemplateResult;
  if (state === 'heating') {
    wire = svg`<g class="glow">
        ${stroke(shape, 'halo-outer', color, width + 13, 0.35)}${stroke(shape, 'halo-inner', '#fff', width + 7, 0.45)}
      </g>
      ${stroke(shape, 'edge', '#fff', width + 3)}${stroke(shape, 'wire', color, width)}
      ${coil ? stroke(shape, 'run', '#fff', 2) : ''}`;
  } else if (state === 'recovery') {
    const dim = 'var(--hwt-recovery)';
    wire = svg`${stroke(shape, 'halo-outer', dim, width + 11, 0.22)}${stroke(shape, 'edge', '#fff', width + 4)}
      ${stroke(shape, 'wire', dim, width)}${coil ? stroke(shape, 'run slow', '#fff', 2) : ''}`;
  } else {
    wire = svg`${stroke(shape, 'edge', 'var(--card-background-color, #fff)', width + 2.5, 0.55)}
      ${stroke(shape, 'wire', 'var(--hwt-idle)', width)}`;
  }
  // The medium colour is for the dimmed colour of heat recovery, which the styles mix.
  return svg`<g class="heater ${options.heater}" data-state=${state} style="--hwt-medium: ${options.colors.medium}">${wire}${coil ? '' : box(shape)}</g>`;
}

/** The warmth in the water during a heating run, rising from the heater. */
function effect(id: string, data: TankData, options: CardOptions, shape: HeaterShape, warmth: number) {
  const kind = options.heating_effect;
  if (kind === 'none') return '';
  const width = shape.right - shape.left;
  const rise = warmedRise(data.layers.profile, data.layers.unusable, shape.top);
  const at = (share: number): number => shape.left + width * share;
  let marks: SVGTemplateResult | SVGTemplateResult[];
  if (kind === 'halo') {
    marks = svg`<ellipse class="aura" cx=${at(0.5)} cy=${(shape.top + shape.bottom) / 2} rx=${width * 0.95}
      ry=${(shape.bottom - shape.top) / 2 + 34} fill="url(#${id}-tint)" />`;
  } else if (kind === 'waves') {
    // A wave is 22 units high and starts 9 units above the heater.
    const up = Math.max(10, rise.travel - 31);
    marks = [0.12, 0.5, 0.88].map(
      (share, i) => svg`<path class="wave" style="--rise: ${-up}px; animation-delay: ${-i * 1.2}s"
        d="M${at(share)} ${shape.top - 9}q5 -5.5 0 -11t0 -11" />`,
    );
  } else {
    marks = [0.1, 0.62, 0.34, 0.9, 0.2, 0.76].map(
      (share, i) => svg`<ellipse class="patch" style="--rise: ${-rise.travel}px; animation-delay: ${-i * 0.83}s"
        cx=${at(share)} cy=${shape.top + (i % 2) * 6} rx="24" ry="17" fill="url(#${id}-tint)" />`,
    );
  }
  const light = tint(warmth, options.colors);
  return svg`<radialGradient id="${id}-tint">
      <stop offset="0" stop-color=${light} stop-opacity="0.9" />
      <stop offset="1" stop-color=${light} stop-opacity="0" />
    </radialGradient>
    <g class="effect ${kind}" data-end=${rise.end} data-travel=${rise.travel} clip-path="url(#${id}-inside)">
      ${marks}
    </g>`;
}

function marker(data: TankData): SVGTemplateResult {
  const y = yOfHeight(data.layers.sensor);
  return svg`<g class="marker">
    <path d="M${MARKER.line} ${y}H${MARKER.dot - MARKER.radius}" />
    <circle class=${data.tank_sensor === null ? 'hollow' : 'measured'} cx=${MARKER.dot} cy=${y} r=${MARKER.radius} />
  </g>`;
}

/**
 * The drawing of a tank with values; in the compact layout without the heater, its effect and the sensor marker.
 * `id` is unique on the page: the gradients and the clip path carry it.
 */
export function tankDrawing(
  id: string,
  data: TankData,
  options: CardOptions,
  now: number,
  label: string,
): SVGTemplateResult {
  const { colors } = options;
  const { profile, unusable } = data.layers;
  const compact = options.layout === 'compact';
  const view = viewBox(options.pipes, compact);
  const state = heaterState(data, now);
  const shape = heaterShape(options.heater, unusable);
  const gradient = coilHasTemperatures(data, options);
  const flow = data.flow ?? 0;
  const color = gradient ? `url(#${id}-coil)` : colors.medium;
  // The temperature whose colour the warmth has: without the coil's temperatures, the medium colour's.
  const warmth = gradient ? flow : COLOR_STOPS.medium;
  return svg`<svg viewBox="${view.x} ${view.y} ${view.width} ${view.height}" role="img" aria-label=${label}>
    <defs>
      <linearGradient id="${id}-water" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${INNER_BOTTOM} y2=${INNER_TOP}>
        ${waterStops(profile, colors).map(({ offset, color }) => svg`<stop offset=${offset} stop-color=${color} />`)}
      </linearGradient>
      <clipPath id="${id}-inside"><path d=${INNER_PATH} /></clipPath>
      ${
        gradient
          ? svg`<linearGradient id="${id}-coil" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${shape.top}
              y2=${shape.bottom}>
              ${COIL_STOPS.map((share) => {
                const celsius = flow + ((data.return ?? 0) - flow) * share;
                return svg`<stop offset=${share} stop-color=${waterColor(celsius, colors)} />`;
              })}
            </linearGradient>`
          : ''
      }
    </defs>
    ${pipes(
      options.pipes,
      waterColor(profile[profile.length - 1] ?? data.t_cold, colors),
      waterColor(data.t_cold, colors),
      showerFlows(data, now),
    )}
    ${wall()}
    <path class="water" d=${INNER_PATH} fill="url(#${id}-water)" />
    ${
      compact
        ? ''
        : svg`${state === 'heating' ? effect(id, data, options, shape, warmth) : ''}
          ${heater(state, shape, color, options)}${marker(data)}`
    }
  </svg>`;
}

/** The tank without an estimate: its wall and pipes, without water. */
export function emptyTankDrawing(options: CardOptions, label: string): SVGTemplateResult {
  const view = viewBox(options.pipes, options.layout === 'compact');
  const grey = 'var(--divider-color)';
  return svg`<svg viewBox="${view.x} ${view.y} ${view.width} ${view.height}" role="img" aria-label=${label}>
    ${pipes(options.pipes, grey, grey, false)}
    ${wall()}
    <path class="hollow-inside" d=${INNER_PATH} />
  </svg>`;
}
