// The drawing's coordinates, in the units of the SVG's view box. Heights are fractions of the tank from the bottom
// and map to the inside of the wall.
import type { Heater, Pipes } from '../types';

export const TANK = { centre: 150, width: 126, top: 46, bottom: 314, dome: 24, wall: 9 } as const;

export const LEFT = TANK.centre - TANK.width / 2;
export const RIGHT = TANK.centre + TANK.width / 2;
export const INNER_TOP = TANK.top + TANK.wall;
export const INNER_BOTTOM = TANK.bottom - TANK.wall;
const INNER_HEIGHT = INNER_BOTTOM - INNER_TOP;

export const PIPE_WIDTH = 12;
export const COIL_WIRE = 5;
export const ELEMENT_ROD = 8.5;
/** The height of the whole coil, its wire included. */
export const COIL_HEIGHT = 66;
const COIL_PASSES = 4;
/** The strip along the left wall that the heater leaves free for the sensor's dot. */
const SENSOR_STRIP = 27;

/** The sensor marker: its line starts outside the wall and ends in a dot inside. */
export const MARKER = { line: LEFT - 10, dot: LEFT + TANK.wall + 9, radius: 5 } as const;

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The part of the drawing that is shown: bent pipes run further to the right. The compact layout has no sensor marker
 * and no coil pipes outside the tank, so it is cut close to the wall and the pipes.
 */
export function viewBox(pipes: Pipes, compact = false): ViewBox {
  if (compact) return { x: LEFT - 2, y: -6, width: pipes === 'bent' ? 188 : TANK.width + 4, height: 362 };
  return { x: LEFT - 11, y: -6, width: pipes === 'bent' ? 198 : 174, height: 362 };
}

export const yOfHeight = (height: number): number => INNER_BOTTOM - height * INNER_HEIGHT;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** A rectangle with domed ends: the tank's outside and the inside of its wall. */
function domed(x0: number, x1: number, y0: number, y1: number, dome: number): string {
  const rx = String((x1 - x0) / 2);
  return (
    `M${String(x0)} ${String(y0 + dome)}A${rx} ${String(dome)} 0 0 1 ${String(x1)} ${String(y0 + dome)}` +
    `V${String(y1 - dome)}A${rx} ${String(dome)} 0 0 1 ${String(x0)} ${String(y1 - dome)}Z`
  );
}

export const OUTER_PATH = domed(LEFT, RIGHT, TANK.top, TANK.bottom, TANK.dome);
export const INNER_PATH = domed(
  LEFT + TANK.wall,
  RIGHT - TANK.wall,
  INNER_TOP,
  INNER_BOTTOM,
  TANK.dome - TANK.wall * 0.6,
);

export interface PipeShapes {
  /** Drawn in the direction of the flow: out of the tank at the top. */
  outlet: string;
  /** Drawn in the direction of the flow: into the tank at the bottom. */
  inlet: string;
  arrow: string;
}

export function pipeShapes(pipes: Pipes): PipeShapes {
  const c = TANK.centre;
  const head = PIPE_WIDTH;
  if (pipes === 'bent') {
    return {
      outlet: `M${String(c)} ${String(TANK.top + 20)}V34Q${String(c)} 20 ${String(c + 14)} 20H${String(c + 102)}`,
      inlet: `M${String(c + 120)} 340H${String(c + 14)}Q${String(c)} 340 ${String(c)} 326V${String(TANK.bottom - 20)}`,
      arrow: `M${String(c + 101)} ${String(20 - head)}L${String(c + 121)} 20L${String(c + 101)} ${String(20 + head)}Z`,
    };
  }
  return {
    outlet: `M${String(c)} ${String(TANK.top + 20)}V12`,
    inlet: `M${String(c)} 348V${String(TANK.bottom - 20)}`,
    arrow: `M${String(c - head)} 13L${String(c)} -3L${String(c + head)} 13Z`,
  };
}

export interface HeaterShape {
  /** The wire or the rod; a coil is drawn from its top entry to its bottom exit. */
  path: string;
  width: number;
  /** The centre lines of the top and the bottom. */
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** The heater, with its lowest part just above the unusable water, within 0.10-0.35 so that it fits in the tank. */
export function heaterShape(heater: Heater, unusable: number): HeaterShape {
  const lowest = yOfHeight(clamp(unusable, 0.1, 0.35));
  const left = LEFT + TANK.wall + SENSOR_STRIP;
  const right = RIGHT - TANK.wall - 14;
  if (heater === 'element') {
    const y = lowest - ELEMENT_ROD / 2;
    return {
      path: `M${String(RIGHT + 4)} ${String(y)}H${String(left)}`,
      width: ELEMENT_ROD,
      top: y,
      bottom: y,
      left,
      right,
    };
  }
  const bottom = lowest - COIL_WIRE / 2;
  const gap = (COIL_HEIGHT - COIL_WIRE) / (COIL_PASSES - 1);
  const radius = gap / 2;
  const top = bottom - gap * (COIL_PASSES - 1);
  const outside = String(RIGHT + 14);
  let path = `M${outside} ${String(top)}`;
  for (let pass = 0; pass < COIL_PASSES - 1; pass++) {
    const leftwards = pass % 2 === 0;
    const x = String(leftwards ? left + radius : right - radius);
    const next = String(top + gap * (pass + 1));
    path += `H${x}A${String(radius)} ${String(radius)} 0 0 ${leftwards ? '0' : '1'} ${x} ${next}`;
  }
  path += `H${outside}`;
  return { path, width: COIL_WIRE, top, bottom, left, right };
}

/** The temperature of a profile at a height, between its samples. */
export function temperatureAt(profile: readonly number[], height: number): number {
  const position = clamp(height, 0, 1) * (profile.length - 1);
  const index = Math.floor(position);
  const low = profile[index] ?? 0;
  const high = profile[index + 1] ?? low;
  return low + (high - low) * (position - index);
}

export interface Rise {
  /** The height at which the warmed zone ends. */
  end: number;
  /** How far the waves and patches rise, in drawing units. */
  travel: number;
}

/**
 * Where the warmth of a heating run rises to: the first height above the heater where the water is more than 0.5 K
 * warmer than just above the heater, or the top of the tank. The travel is limited to 40-150 units, so that the
 * effect stays visible in a tank without such a zone and does not get too fast in an empty one.
 */
export function warmedRise(profile: readonly number[], unusable: number, heaterTop: number): Rise {
  const above = unusable + 0.05;
  const limit = temperatureAt(profile, above) + 0.5;
  const last = profile.length - 1;
  const index = profile.findIndex((value, i) => i / last > above && value > limit);
  const end = index < 0 ? 1 : index / last;
  return { end, travel: clamp(heaterTop - yOfHeight(end), 40, 150) };
}
