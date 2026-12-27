// The full layout: the tank with its temperatures beside it, the figures and status texts, and the bar.
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { LOSS_COLOR, waterColor } from '../lib/colors';
import { clockTime, degrees, energy, temperature, volume } from '../lib/format';
import { heaterShape, MARKER, RIGHT, viewBox, yOfHeight, type ViewBox } from '../lib/geometry';
import { barSegments, heaterState, showerFlows, type BarPart } from '../lib/state';
import { STRINGS } from '../strings';
import type { CardMessage, CardOptions, HassLike, TankData } from '../types';
import { figure, ICONS, minutes, type OpenDetails } from './parts';
import { coilHasTemperatures, emptyTankDrawing, tankDrawing } from './tank';

/** The heights of the labels "top" and "bottom" when the sensor's label leaves them there. */
const TOP_LABEL = 0.93;
const BOTTOM_LABEL = 0.05;
/** The room between a pipe of the coil and its temperature, in drawing units: more than half the heater's glow. */
const COIL_LABEL_GAP = 11;

const percentX = (view: ViewBox, x: number): string => `${String(((x - view.x) / view.width) * 100)}%`;
const percentY = (view: ViewBox, y: number): string => `${String(((y - view.y) / view.height) * 100)}%`;

/** A temperature beside the tank. The sensor's, with an entity behind it, is a button for the entity's details. */
function label(
  name: 'top' | 'sensor' | 'bottom',
  value: string,
  top: string,
  entityId: string | null = null,
  open?: OpenDetails,
): TemplateResult {
  const parts = html`<b>${value}</b><span>${STRINGS[name]}</span>`;
  if (entityId === null || !open) return html`<div class="label ${name}" style=${styleMap({ top })}>${parts}</div>`;
  return html`<button
    type="button"
    class="label ${name}"
    style=${styleMap({ top })}
    @click=${() => {
      open(entityId);
    }}
  >
    ${parts}
  </button>`;
}

/** Lets a tap on the marker in the drawing open the sensor's details; the label is the button for the keyboard. */
function markerTarget(data: TankData, view: ViewBox, open: OpenDetails) {
  const entityId = data.entities.tank_sensor;
  if (entityId === null) return nothing;
  const style = {
    left: percentX(view, MARKER.line),
    width: percentX(view, view.x + MARKER.dot + MARKER.radius - MARKER.line),
    top: percentY(view, yOfHeight(data.layers.sensor)),
  };
  return html`<span
    class="marker-target"
    style=${styleMap(style)}
    @click=${() => {
      open(entityId);
    }}
  ></span>`;
}

/** The temperatures left of the tank. The sensor's label stays at its marker; the other two make room for it. */
function temperatures(hass: HassLike | undefined, data: TankData, view: ViewBox, open: OpenDetails): TemplateResult {
  const { profile, sensor } = data.layers;
  const at = percentY(view, yOfHeight(sensor));
  const reading = data.tank_sensor === null ? STRINGS.noValue : temperature(hass, data.tank_sensor, true);
  return html`<div class="labels">
    ${label(
      'top',
      temperature(hass, profile[profile.length - 1] ?? data.t_cold),
      `min(${percentY(view, yOfHeight(TOP_LABEL))}, calc(${at} - var(--label-height)))`,
    )}
    ${label('sensor', reading, at, data.entities.tank_sensor, open)}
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

/** A status text with its icon. */
function status(name: string, icon: string, text: string): TemplateResult {
  return html`<div class="row status ${name}">
    <ha-icon .icon=${icon} aria-hidden="true"></ha-icon>
    <div>${text}</div>
  </div>`;
}

function figures(hass: HassLike | undefined, data: TankData, options: CardOptions, open: OpenDetails): TemplateResult {
  const range =
    data.minutes_low === data.minutes_high
      ? nothing
      : html`<span class="range">${STRINGS.range(data.minutes_low, data.minutes_high)}</span>`;
  return html`
    ${figure(
      'minutes',
      ICONS.shower_minutes,
      html`${minutes(data, options)}${range}<span>${STRINGS.showerLeft}</span>`,
      data.entities.shower_minutes,
      open,
    )}
    ${figure(
      'shower-water',
      ICONS.shower_litres,
      html`<b>${volume(hass, data.shower_litres)}</b><span>${STRINGS.showerWater}</span>`,
      data.entities.shower_litres,
      open,
    )}
    ${figure(
      'hot-water',
      ICONS.tank_litres,
      html`<b>${volume(hass, data.tank_litres)}</b><span>${STRINGS.hotWater}</span>`,
      data.entities.tank_litres,
      open,
    )}
  `;
}

function statuses(hass: HassLike | undefined, data: TankData, now: number): TemplateResult {
  const state = heaterState(data, now);
  return html`<div class="statuses">
    ${state === 'heating' ? status('heating', ICONS.heating, STRINGS.heating) : nothing}
    ${state === 'recovery' ? status('recovery', ICONS.recovery, STRINGS.recovery) : nothing}
    ${showerFlows(data, now) ? status('shower', ICONS.shower, STRINGS.shower) : nothing}
    ${
      data.heat_below >= 0.1
        ? status('heat-below', ICONS.heatBelow, STRINGS.heatBelow(energy(hass, data.heat_below)))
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
  /** Undefined until the subscription's first answer. */
  message: CardMessage | undefined;
  options: CardOptions;
  hass: HassLike | undefined;
  now: number;
  open: OpenDetails;
}

export function fullLayout({ id, message, options, hass, now, open }: ViewInput): TemplateResult {
  if (message?.status !== 'ok') {
    return html`<div class="body without-data">
      <div class="tank ${options.pipes}">
        <div class="labels"></div>
        <div class="drawing">${emptyTankDrawing(options, STRINGS.noTank)}</div>
      </div>
      <div class="info reason" role="status">${message ? STRINGS[message.status] : nothing}</div>
    </div>`;
  }
  const view = viewBox(options.pipes);
  return html`<div class="body">
      <div class="tank ${options.pipes}">
        ${temperatures(hass, message, view, open)}
        <div class="drawing">
          ${tankDrawing(id, message, options, now, STRINGS.tank(volume(hass, message.tank_litres)))}
          ${coilTemperatures(hass, message, options, view)}${markerTarget(message, view, open)}
        </div>
      </div>
      <div class="info">${figures(hass, message, options, open)}${statuses(hass, message, now)}</div>
    </div>
    ${bar(hass, message, options, now)}`;
}
