// The compact layout: the tank with its layers and pipes, and the shower minutes.
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { volume } from '../lib/format';
import { viewBox } from '../lib/geometry';
import { STRINGS } from '../strings';
import type { ViewInput } from './full';
import { figure, minutes } from './parts';
import { emptyTankDrawing, tankDrawing } from './tank';

export function compactLayout({ id, message, options, hass, now, open }: ViewInput): TemplateResult {
  if (message?.status !== 'ok') {
    return html`<div class="compact without-data">
      <div class="drawing">${emptyTankDrawing(options, STRINGS.noTank)}</div>
      <div class="reason" role="status">${message ? STRINGS[message.status] : nothing}</div>
    </div>`;
  }
  // The drawing is as wide as its shape asks at the card's height, so that the space is left on both sides.
  const view = viewBox(options.pipes, true);
  const shape = styleMap({ '--shape': `${String(view.width)} / ${String(view.height)}` });
  return html`<div class="compact">
    <div class="drawing" style=${shape}>
      ${tankDrawing(id, message, options, now, STRINGS.tank(volume(hass, message.tank_litres)))}
    </div>
    ${figure(
      'minutes',
      null,
      html`${minutes(message, options)}<span>${STRINGS.showerLeft}</span>`,
      message.entities.shower_minutes,
      open,
    )}
  </div>`;
}
