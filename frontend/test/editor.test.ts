import { LitElement } from 'lit';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import '../src/index';
import type { CardConfig } from '../src/lib/config';
import { configFromForm, editorSchema, fieldHelper, fieldLabel, formData, type Field } from '../src/lib/editor';

/** Records what the editor gives Home Assistant's form. */
class FormStub extends LitElement {
  static override properties = { hass: {}, data: {}, schema: {}, computeLabel: {}, computeHelper: {} };
  declare data: Record<string, unknown>;
  declare schema: readonly Field[];
}

beforeAll(() => {
  customElements.define('ha-form', FormStub);
});

afterEach(() => {
  document.body.replaceChildren();
});

const TYPE = 'custom:hot-water-tank-card';
const EVERY_FIELD = ['device_id', 'layout', 'heater', 'pipes', 'heating_effect', 'low_minutes', 'colors'];

async function editor(config: CardConfig) {
  const element = document.createElement('hot-water-tank-card-editor');
  const saved: CardConfig[] = [];
  element.addEventListener('config-changed', (event) => {
    saved.push((event as CustomEvent<{ config: CardConfig }>).detail.config);
  });
  element.setConfig(config);
  document.body.append(element);
  await element.updateComplete;
  const form = (): FormStub => {
    const found = element.shadowRoot?.querySelector<FormStub>('ha-form');
    if (!found) throw new Error('no form');
    return found;
  };
  /** What the form does when the user changes a field. */
  const change = async (values: Record<string, unknown>): Promise<void> => {
    form().dispatchEvent(new CustomEvent('value-changed', { detail: { value: { ...form().data, ...values } } }));
    await element.updateComplete;
  };
  const names = (): string[] => form().schema.map((field) => field.name);
  return { element, form, change, names, saved };
}

describe('Visual editor', () => {
  test('every option of the card has a field', async () => {
    const { names, form } = await editor({ type: TYPE });
    expect(names()).toEqual(EVERY_FIELD);
    expect(
      form()
        .schema.find((field) => field.name === 'colors')
        ?.schema?.map((field) => field.name),
    ).toEqual(['cold', 'medium', 'hot']);
  });

  test('the dropdowns cannot be cleared, the device field can', () => {
    const fields = editorSchema('full').filter((field) => field.selector && 'select' in field.selector);
    expect(fields.map((field) => [field.name, field.required])).toEqual([
      ['layout', true],
      ['heater', true],
      ['pipes', true],
      ['heating_effect', true],
    ]);
    expect(editorSchema('full')[0]?.required).toBeUndefined();
  });

  test('an option that YAML leaves empty is not filled in by another change', async () => {
    const { change, saved } = await editor({ type: TYPE, pipes: null });
    await change({ layout: 'compact' });
    expect(saved).toEqual([{ type: TYPE, layout: 'compact' }]);
  });

  test('a frozen configuration can be edited', async () => {
    const { change, saved } = await editor(Object.freeze({ type: TYPE, colors: Object.freeze({ hot: '#aa0000' }) }));
    await change({ pipes: 'bent' });
    expect(saved).toEqual([{ type: TYPE, colors: { hot: '#aa0000' }, pipes: 'bent' }]);
  });

  test('Choosing a tank: the device field offers only devices of this integration', () => {
    expect(editorSchema('full')[0]?.selector).toEqual({
      device: { filter: { integration: 'hot_water_tank_estimator' } },
    });
  });

  test('Heater field in the compact layout: hidden, its value kept, and Element again in full', async () => {
    const { change, names, form, saved } = await editor({ type: TYPE, heater: 'element' });
    await change({ layout: 'compact' });
    expect(names()).toEqual(['device_id', 'layout', 'pipes', 'low_minutes', 'colors']);
    expect(saved.at(-1)).toEqual({ type: TYPE, heater: 'element', layout: 'compact' });
    await change({ layout: 'full' });
    expect(names()).toEqual(EVERY_FIELD);
    expect(form().data['heater']).toBe('element');
    expect(saved.at(-1)).toMatchObject({ heater: 'element', layout: 'full' });
    const heater = form().schema.find((field) => field.name === 'heater');
    expect(JSON.stringify(heater)).toContain('{"value":"element","label":"Element"}');
  });

  test('shows the defaults and writes none that the user did not choose', async () => {
    const { change, form, saved } = await editor({ type: TYPE });
    expect(form().data).toMatchObject({
      layout: 'full',
      heater: 'coil',
      pipes: 'straight',
      heating_effect: 'waves',
      low_minutes: 10,
      colors: { cold: [3, 155, 229], medium: [255, 167, 38], hot: [219, 68, 55] },
    });
    await change({ device_id: 'tank-a' });
    expect(saved).toEqual([{ type: TYPE, device_id: 'tank-a' }]);
    await change({ pipes: 'bent' });
    expect(saved.at(-1)).toEqual({ type: TYPE, device_id: 'tank-a', pipes: 'bent' });
  });

  test('keeps what the card configuration holds besides the options', () => {
    const before = { type: TYPE, grid_options: { columns: 12 } };
    expect(configFromForm(before, formData(before))).toEqual(before);
  });

  test('a chosen colour is written as the list of the selector, an unchanged one keeps its form', async () => {
    const { change, saved } = await editor({ type: TYPE, colors: { hot: '#aa0000' } });
    await change({ colors: { cold: [3, 155, 229], medium: [0, 255, 0], hot: [170, 0, 0] } });
    expect(saved.at(-1)).toEqual({ type: TYPE, colors: { medium: [0, 255, 0], hot: '#aa0000' } });
    await change({ colors: { cold: [3, 155, 229], medium: [255, 167, 38], hot: [170, 0, 0] } });
    expect(saved.at(-1)).toEqual({ type: TYPE, colors: { hot: '#aa0000' } });
  });

  test('a field that the user empties stays empty until the configuration changes from outside', async () => {
    const { element, change, form, saved } = await editor({ type: TYPE, low_minutes: 5 });
    await change({ low_minutes: undefined });
    expect(saved.at(-1)).toEqual({ type: TYPE });
    expect(form().data['low_minutes']).toBeUndefined();
    element.setConfig({ type: TYPE });
    await element.updateComplete;
    expect(form().data['low_minutes']).toBeUndefined();
    element.setConfig({ type: TYPE, pipes: 'bent' });
    await element.updateComplete;
    expect(form().data['low_minutes']).toBe(10);
  });

  test('a cleared device is left out', async () => {
    const { change, saved } = await editor({ type: TYPE, device_id: 'tank-a' });
    await change({ device_id: '' });
    expect(saved.at(-1)).toEqual({ type: TYPE });
  });

  test('labels in title case, with a helper where the label is not enough', () => {
    expect(editorSchema('full').map(fieldLabel)).toEqual([
      'Tank',
      'Layout',
      'Heater',
      'Water Pipes',
      'Heating Effect',
      'Low Warning Below',
      'Water Colours',
    ]);
    expect(fieldHelper({ name: 'low_minutes' })).toContain('0 turns the warning off');
    expect(fieldHelper({ name: 'pipes' })).toBe('');
    expect(fieldHelper({ name: 'colors' })).toContain('delete it in the YAML');
  });
});
