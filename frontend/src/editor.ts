// The visual editor: Home Assistant's own `ha-form`, with the fields of the chosen layout.
import { html, LitElement, nothing, type TemplateResult } from 'lit';
import type { CardConfig } from './lib/config';
import { defineOnce } from './lib/define';
import { configFromForm, editorSchema, fieldHelper, fieldLabel, formData } from './lib/editor';
import type { HassLike } from './types';

export const EDITOR_TAG = 'hot-water-tank-card-editor';

export class HotWaterTankCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    config: { attribute: false },
  };

  declare hass: HassLike | undefined;
  declare config: CardConfig | undefined;

  /** Fields the user just emptied: they stay empty, so that typing does not add to a default that came back. */
  private emptied = new Set<string>();

  constructor() {
    super();
    // Home Assistant may define `ha-form` only after the editor was made.
    if (!customElements.get('ha-form')) {
      void customElements.whenDefined('ha-form').then(() => {
        this.requestUpdate();
      });
    }
  }

  /** Called by Home Assistant with the card's configuration, also after edits in the code editor. */
  setConfig(config: CardConfig): void {
    // Home Assistant hands back the configuration that the editor just sent: that is not a change from outside.
    if (JSON.stringify(config) !== JSON.stringify(this.config)) this.emptied = new Set();
    this.config = config;
  }

  private readonly changed = (event: CustomEvent<{ value: Record<string, unknown> }>): void => {
    event.stopPropagation();
    if (!this.config) return;
    const { value } = event.detail;
    for (const [name, entry] of Object.entries(value)) {
      if (entry === undefined || entry === '') this.emptied.add(name);
      else this.emptied.delete(name);
    }
    this.config = configFromForm(this.config, value);
    this.dispatchEvent(
      new CustomEvent('config-changed', { detail: { config: this.config }, bubbles: true, composed: true }),
    );
    this.requestUpdate();
  };

  override render(): TemplateResult | typeof nothing {
    const { config } = this;
    if (!config || !customElements.get('ha-form')) return nothing;
    return html`<ha-form
      .hass=${this.hass}
      .data=${formData(config, this.emptied)}
      .schema=${editorSchema(config['layout'])}
      .computeLabel=${fieldLabel}
      .computeHelper=${fieldHelper}
      @value-changed=${this.changed}
    ></ha-form>`;
  }
}

defineOnce(EDITOR_TAG, HotWaterTankCardEditor);

declare global {
  interface HTMLElementTagNameMap {
    [EDITOR_TAG]: HotWaterTankCardEditor;
  }
}
