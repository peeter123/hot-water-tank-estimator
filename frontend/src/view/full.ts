// The full layout: the tank with its temperatures beside it, the figures and status texts, and the bar.
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { LOSS_COLOR, waterColor } from '../lib/colors';
import { clockTime, degrees, energy, temperature, volume } from '../lib/format';
import { heaterShape, RIGHT, viewBox, yOfHeight, type ViewBox } from '../lib/geometry';
import { barSegments, heaterState, lowWarning, showerFlows, type BarPart } from '../lib/state';
import { NBSP, STRINGS } from '../strings';
import type { CardOptions, HassLike, TankData, TankMessage } from '../types';
import { coilHasTemperatures, emptyTankDrawing, tankDrawing } from './tank';

/** The icons of the texts beside the tank; the figures have the icon of their entity. */
export const ICONS = {
  shower_minutes: 'mdi:timer-outline',
  shower_litres: 'mdi:shower-head',
  tank_litres: 'mdi:water-boiler',
  heating: 'mdi:heat-wave',
  recovery: 'mdi:recycle',
  shower: 'mdi:water',
  heatBelow: 'mdi:thermometer-chevron-up',
} as const;

/** The heights of the labels "top" and "bottom" when the sensor's label leaves them there. */
const TOP_LABEL = 0.93;
const BOTTOM_LABEL = 0.05;
/** The room between a pipe of the coil and its temperature, in drawing units: more than half the heater's glow. */
const COIL_LABEL_GAP = 11;

const percentX = (view: ViewBox, x: number): string => `${String(((x - view.x) / view.width) * 100)}%`;
const percentY = (view: ViewBox, y: number): string => `${String(((y - view.y) / view.height) * 100)}%`;

function label(name: 'top' | 'sensor' | 'bottom', value: string, top: string): TemplateResult {
  return html`<div class="label ${name}" style=${styleMap({ top })}><b>${value}</b><span>${STRINGS[name]}</span></div>`;
}

/** The temperatures left of the tank. The sensor's label stays at its marker; the other two make room for it. */
function temperatures(hass: HassLike | undefined, data: TankData, view: ViewBox): TemplateResult {
  const { profile, sensor } = data.layers;
  const at = percentY(view, yOfHeight(sensor));
  const reading = data.tank_sensor === null ? STRINGS.noValue : temperature(hass, data.tank_sensor, true);
  return html`<div class="labels">
    ${label(
      'top',
      temperature(hass, profile[profile.length - 1] ?? data.t_cold),
      `min(${percentY(view, yOfHeight(TOP_LABEL))}, calc(${at} - var(--label-height)))`,
    )}
    ${label('sensor', reading, at)}
    ${label(
      'bottom',
      temperature(hass, profile[0] ?? data.t_cold),
      `max(${percentY(view, yOfHeight(BOTTOM_LABEL))}, calc(${at} + var(--label-height)))`,
    )}
  </div>`;
}

/** The flow temperature above the coil's top pipe and the return temperature below its bottom pipe. */
function coilTemperatures(hass: HassLike | undefined, data: TankData, options: CardOptions, view: ViewBox) {
  if (!coilHasTemperatures(data, options)) return nothing;
  const shape = heaterShape(options.heater, data.layers.unusable);
  const left = percentX(view, RIGHT + 3);
  const value = (name: 'flow' | 'return', celsius: number, y: number): TemplateResult =>
    html`<span class="coil-temperature ${name}-temperature" style=${styleMap({ left, top: percentY(view, y) })}
      ><span class="hidden">${STRINGS[name]} </span>${degrees(hass, celsius)}</span
    >`;
  return [
    value('flow', data.flow ?? 0, shape.top - COIL_LABEL_GAP),
    value('return', data.return ?? 0, shape.bottom + COIL_LABEL_GAP),
  ];
}

function row(name: string, icon: string, content: TemplateResult | string): TemplateResult {
  return html`<div class="row ${name}">
    <ha-icon .icon=${icon} aria-hidden="true"></ha-icon>
    <div>${content}</div>
  </div>`;
}

function figures(hass: HassLike | undefined, data: TankData, options: CardOptions): TemplateResult {
  const range =
    data.minutes_low === data.minutes_high
      ? nothing
      : html`<span class="range">${STRINGS.range(data.minutes_low, data.minutes_high)}</span>`;
  return html`
    ${row(
      'minutes',
      ICONS.shower_minutes,
      html`<div class="big ${lowWarning(data.shower_minutes, options.low_minutes)}">
          ${data.shower_minutes}${NBSP}<small>${STRINGS.minutes}</small>
        </div>
        ${range}<span>${STRINGS.showerLeft}</span>`,
    )}
    ${row(
      'shower-water',
      ICONS.shower_litres,
      html`<b>${volume(hass, data.shower_litres)}</b><span>${STRINGS.showerWater}</span>`,
    )}
    ${row(
      'hot-water',
      ICONS.tank_litres,
      html`<b>${volume(hass, data.tank_litres)}</b><span>${STRINGS.hotWater}</span>`,
    )}
  `;
}

function statuses(hass: HassLike | undefined, data: TankData, now: number): TemplateResult {
  const state = heaterState(data, now);
  return html`<div class="statuses">
    ${state === 'heating' ? row('status heating', ICONS.heating, STRINGS.heating) : nothing}
    ${state === 'recovery' ? row('status recovery', ICONS.recovery, STRINGS.recovery) : nothing}
    ${showerFlows(data, now) ? row('status shower', ICONS.shower, STRINGS.shower) : nothing}
    ${
      data.heat_below >= 0.1
        ? row('status heat-below', ICONS.heatBelow, STRINGS.heatBelow(energy(hass, data.heat_below)))
        : nothing
    }
  </div>`;
}

function bar(hass: HassLike | undefined, data: TankData, options: CardOptions, now: number): TemplateResult {
  const colors: Record<BarPart, string> = {
    left: waterColor(data.t_charged, options.colors),
    showers: options.colors.medium,
    other: waterColor(data.t_cold, options.colors),
    loss: LOSS_COLOR,
  };
  const segments = barSegments(data.heat);
  return html`<div class="use">
    <div class="title">
      <span>${STRINGS.barTitle}</span>
      <span class="since">${STRINGS.since(clockTime(hass, data.heat.since, now))}</span>
    </div>
    <div class="bar">
      ${segments
        .filter((segment) => segment.value > 0)
        .map(
          (segment) =>
            html`<div
              class="segment ${segment.part}"
              style=${styleMap({ width: `${String(segment.share * 100)}%`, background: colors[segment.part] })}
            ></div>`,
        )}
    </div>
    <div class="legend">
      ${segments.map(
        (segment) =>
          html`<div class=${segment.part}>
            <i style=${styleMap({ background: colors[segment.part] })}></i>${STRINGS[segment.part]}
            ${energy(hass, segment.value)}
          </div>`,
      )}
    </div>
  </div>`;
}

export interface ViewInput {
  /** Unique on the page, for the ids inside the drawing. */
  id: string;
  message: TankMessage;
  options: CardOptions;
  hass: HassLike | undefined;
  now: number;
}

export function fullLayout({ id, message, options, hass, now }: ViewInput): TemplateResult {
  if (message.status !== 'ok') {
    return html`<div class="body without-data">
      <div class="tank ${options.pipes}">
        <div class="labels"></div>
        <div class="drawing">${emptyTankDrawing(options, STRINGS.noTank)}</div>
      </div>
      <div class="info reason">${STRINGS[message.status]}</div>
    </div>`;
  }
  const view = viewBox(options.pipes);
  return html`<div class="body">
      <div class="tank ${options.pipes}">
        ${temperatures(hass, message, view)}
        <div class="drawing">
          ${tankDrawing(id, message, options, now, STRINGS.tank(volume(hass, message.tank_litres)))}
          ${coilTemperatures(hass, message, options, view)}
        </div>
      </div>
      <div class="info">${figures(hass, message, options)}${statuses(hass, message, now)}</div>
    </div>
    ${bar(hass, message, options, now)}`;
}
