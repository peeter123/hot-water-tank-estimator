// A stand-in for Home Assistant's `ha-form`, for the preview page only: enough to show the editor's fields, their
// labels and helper texts, and to change a value. The real form looks different.
import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import type { Field } from '../src/lib/editor';

/** Made-up devices of the integration, for the device field. */
const TANKS = [
  ['tank-a', 'Hot water tank'],
  ['tank-b', 'Second hot water tank'],
] as const;

interface SelectorOption {
  value: string;
  label: string;
}

export class HaFormStub extends LitElement {
  static override properties = { data: {}, schema: {}, computeLabel: {}, computeHelper: {} };

  static override styles = css`
    :host {
      display: block;
    }
    .field {
      display: block;
      margin-bottom: 14px;
    }
    .label {
      display: block;
      margin-bottom: 4px;
      font-size: 13px;
      color: var(--secondary-text-color);
    }
    select,
    input[type='number'] {
      box-sizing: border-box;
      width: 100%;
      padding: 9px;
      font: inherit;
      color: inherit;
      background: var(--secondary-background-color);
      border: 0;
      border-bottom: 1px solid var(--secondary-text-color);
      border-radius: 4px 4px 0 0;
    }
    small {
      display: block;
      margin-top: 4px;
      font-size: 12px;
      color: var(--secondary-text-color);
    }
    fieldset {
      margin: 0;
      padding: 10px 12px 0;
      border: 1px solid var(--divider-color);
      border-radius: 8px;
    }
    fieldset .field {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    fieldset .label {
      margin: 0;
    }
  `;

  declare data: Record<string, unknown>;
  declare schema: readonly Field[];
  declare computeLabel: (field: Field) => string;
  declare computeHelper: (field: Field) => string;

  private change(path: readonly string[], value: unknown): void {
    const [name = '', inner] = path;
    const group = (this.data[name] ?? {}) as Record<string, unknown>;
    const data = { ...this.data, [name]: inner === undefined ? value : { ...group, [inner]: value } };
    this.dispatchEvent(new CustomEvent('value-changed', { detail: { value: data } }));
  }

  private select(path: readonly string[], options: readonly SelectorOption[], value: unknown): TemplateResult {
    return html`<select
      @change=${(event: Event) => {
        this.change(path, (event.target as HTMLSelectElement).value);
      }}
    >
      ${options.map(
        (option) => html`<option value=${option.value} ?selected=${option.value === value}>${option.label}</option>`,
      )}
    </select>`;
  }

  private control(field: Field, path: readonly string[], value: unknown): TemplateResult {
    const selector = field.selector ?? {};
    if ('device' in selector) {
      const options = [{ value: '', label: '' }, ...TANKS.map(([id, label]) => ({ value: id, label }))];
      return this.select(path, options, value ?? '');
    }
    if ('select' in selector)
      return this.select(path, (selector['select'] as { options: SelectorOption[] }).options, value);
    if ('color_rgb' in selector) {
      const hex = `#${(value as number[]).map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
      return html`<input
        type="color"
        .value=${hex}
        @change=${(event: Event) => {
          const { value: chosen } = event.target as HTMLInputElement;
          this.change(
            path,
            [1, 3, 5].map((i) => parseInt(chosen.slice(i, i + 2), 16)),
          );
        }}
      />`;
    }
    return html`<input
      type="number"
      .value=${typeof value === 'number' ? String(value) : ''}
      @change=${(event: Event) => {
        const { value: typed } = event.target as HTMLInputElement;
        this.change(path, typed === '' ? undefined : Number(typed));
      }}
    />`;
  }

  private field(field: Field, path: readonly string[]): TemplateResult {
    const helper = this.computeHelper(field);
    const hint = helper === '' ? nothing : html`<small>${helper}</small>`;
    const value = path.reduce<unknown>((found, name) => (found as Record<string, unknown>)[name], this.data);
    if (field.schema) {
      return html`<fieldset class="field-group">
        <legend>${this.computeLabel(field)}</legend>
        ${hint}${field.schema.map((inner) => this.field(inner, [...path, inner.name]))}
      </fieldset>`;
    }
    return html`<label class="field">
      <span class="label">${this.computeLabel(field)}</span>${this.control(field, path, value)}${hint}
    </label>`;
  }

  override render(): TemplateResult {
    return html`${this.schema.map((field) => this.field(field, [field.name]))}`;
  }
}

if (!customElements.get('ha-form')) customElements.define('ha-form', HaFormStub);
