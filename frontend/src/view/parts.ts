// What both layouts are made of: the figures, which open their entity's details, and the reason without values.
import { html, nothing, type TemplateResult } from 'lit';
import { lowWarning } from '../lib/state';
import { NBSP, STRINGS } from '../strings';
import type { CardOptions, TankData } from '../types';

/** Opens the details of an entity; the card changes nothing in Home Assistant. */
export type OpenDetails = (entityId: string) => void;

export const ICONS = {
  shower_minutes: 'mdi:timer-outline',
  shower_litres: 'mdi:shower-head',
  tank_litres: 'mdi:water-boiler',
  heating: 'mdi:heat-wave',
  recovery: 'mdi:recycle',
  shower: 'mdi:water',
  heatBelow: 'mdi:thermometer-chevron-up',
} as const;

/**
 * A figure, with its icon where it has one. With an entity behind it, it is a button that opens the entity's details.
 */
export function figure(
  name: string,
  icon: string | null,
  content: TemplateResult,
  entityId: string | null,
  open: OpenDetails,
): TemplateResult {
  const parts = html`${icon === null ? nothing : html`<ha-icon .icon=${icon} aria-hidden="true"></ha-icon>`}<span
      class="content"
      >${content}</span
    >`;
  if (entityId === null) return html`<div class="row ${name}">${parts}</div>`;
  return html`<button
    type="button"
    class="row ${name}"
    @click=${() => {
      open(entityId);
    }}
  >
    ${parts}
  </button>`;
}

/** The shower minutes in their warning colour, as a number with its unit. */
export function minutes(data: TankData, options: CardOptions): TemplateResult {
  return html`<span class="big ${lowWarning(data.shower_minutes, options.low_minutes)}"
    >${data.shower_minutes}${NBSP}<small>${STRINGS.minutes}</small></span
  >`;
}
