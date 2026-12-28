// The drawing of the tank, per spec requirement. The messages follow the model's formulas (dev/mock-tank.ts).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { mockTank, type MockState } from '../dev/mock-tank';
import { waterColor } from '../src/lib/colors';
import { heaterShape, INNER_PATH, pipeShapes, warmedRise, yOfHeight } from '../src/lib/geometry';
import { DEFAULT_OPTIONS, type CardOptions, type HassLike } from '../src/types';
import { METRIC, mount, type Mounted } from './mount';

const { colors } = DEFAULT_OPTIONS;
const at = (celsius: number): string => waterColor(celsius, colors);
const tank = (state: Partial<MockState> = {}, options: Partial<CardOptions> = {}): Promise<Mounted> =>
  mount(mockTank(state), options);
const RUN = { run: 12, flow: 50, return: 42 } as const;
const inMinutes = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString();
const state = (card: Mounted): string | null => card.one('.heater').getAttribute('data-state');
const wire = (card: Mounted): string | null => card.one('.heater .wire').getAttribute('stroke');
const stops = (card: Mounted, gradient: string): (string | null)[] =>
  card.all(`linearGradient[id$="-${gradient}"] stop`).map((stop) => stop.getAttribute('stop-color'));
/** The height at which the waves or patches end. */
const effectEnd = (card: Mounted): number => Number(card.one('.effect').getAttribute('data-end'));

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('Heater drawing', () => {
  test('Electric boiler: the rod and no coil; figures, layers and bar as with the coil', async () => {
    const message = mockTank();
    const coil = await mount(message);
    const rod = await mount(message, { heater: 'element' });
    expect(rod.all('.heater.element .box')).toHaveLength(1);
    expect(rod.all('.heater.coil')).toHaveLength(0);
    expect(rod.text('.info')).toBe(coil.text('.info'));
    expect(rod.text('.use')).toBe(coil.text('.use'));
    expect(stops(rod, 'water')).toEqual(stops(coil, 'water'));
  });

  test('No heater chosen: the coil', async () => {
    const card = await tank();
    expect(card.all('.heater.coil')).toHaveLength(1);
    expect(card.all('.heater .box')).toHaveLength(0);
  });
});

describe('The water gradient', () => {
  test('runs from the inner bottom to the inner top, with a stop per profile value, and fills the water', async () => {
    const message = mockTank();
    const card = await mount(message);
    const gradient = card.one('linearGradient[id$="-water"]');
    expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse');
    expect(Number(gradient.getAttribute('y1'))).toBe(yOfHeight(0));
    expect(Number(gradient.getAttribute('y2'))).toBe(yOfHeight(1));
    const offsets = card.all('linearGradient[id$="-water"] stop').map((stop) => Number(stop.getAttribute('offset')));
    const samples = message.layers.profile.map((_value, i) => i / 80);
    // The steps between two colours have more stops in between.
    expect(offsets).toEqual(expect.arrayContaining(samples));
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect([offsets[0], offsets.at(-1)]).toEqual([0, 1]);
    expect(card.one('.water').getAttribute('fill')).toBe(`url(#${gradient.id})`);
  });
});

describe('Heating effect', () => {
  test('lies inside the inner wall of the tank', async () => {
    for (const heating_effect of ['waves', 'patches', 'halo'] as const) {
      const card = await tank(RUN, { heating_effect });
      const clip = card.one('clipPath');
      expect(card.one('.effect').getAttribute('clip-path')).toBe(`url(#${clip.id})`);
      expect(clip.querySelector('path')?.getAttribute('d')).toBe(INNER_PATH);
    }
  });

  test('Start of a run: the waves rise from the heater and fade at the bottom of the thermocline', async () => {
    // A thin hot layer: the thermocline of this run starts at about 75 % of the height.
    const card = await tank({ f: 0.7, ...RUN, run: 1 });
    expect(card.all('.effect.waves .wave')).toHaveLength(3);
    expect(effectEnd(card)).toBeGreaterThan(0.72);
    expect(effectEnd(card)).toBeLessThan(0.8);
    const shape = heaterShape('coil', 0.15);
    expect(Number(card.one('.effect').getAttribute('data-travel'))).toBeCloseTo(shape.top - yOfHeight(effectEnd(card)));
  });

  test('End of a run: the waves are still shown', async () => {
    const card = await tank({ f: 0.05, ...RUN, run: 45 });
    expect(card.water(0.5)).toBe(at(57));
    expect(card.all('.effect.waves .wave')).toHaveLength(3);
  });

  test('Flow temperature not known, or an element: the effect is shown as with a known one', async () => {
    const unknown = await tank({ ...RUN, flow: null, return: null });
    const element = await tank(RUN, { heater: 'element' });
    expect(unknown.all('.effect.waves .wave')).toHaveLength(3);
    expect(element.all('.effect.waves .wave')).toHaveLength(3);
  });

  test('each effect draws its own shapes', async () => {
    const patches = await tank(RUN, { heating_effect: 'patches' });
    const halo = await tank(RUN, { heating_effect: 'halo' });
    expect(patches.all('.effect.patches .patch')).toHaveLength(6);
    expect(halo.all('.effect.halo .aura')).toHaveLength(1);
  });

  test('Effect off: no effect, and the heater is lit as before', async () => {
    const card = await tank(RUN, { heating_effect: 'none' });
    expect(card.all('.effect')).toHaveLength(0);
    expect(state(card)).toBe('heating');
    expect(card.all('.heater .glow')).toHaveLength(1);
  });

  test('no effect without a run', async () => {
    expect((await tank({ recovering: true })).all('.effect')).toHaveLength(0);
  });

  test('the travel is limited to 40-150 units', () => {
    const flat = Array.from({ length: 81 }, () => 30);
    const top = heaterShape('coil', 0.15).top;
    expect(warmedRise(flat, 0.15, top).end).toBe(1);
    expect(warmedRise(flat, 0.15, yOfHeight(0.5)).travel).toBeCloseTo(125);
    expect(warmedRise(flat, 0.15, yOfHeight(0.95)).travel).toBe(40);
    expect(warmedRise(flat, 0.15, yOfHeight(0.1)).travel).toBe(150);
  });
});

describe('Heat recovery', () => {
  test('Heat pump heats the house and the tank: the heater is lit dimly and the text says so', async () => {
    const card = await mount({ ...mockTank({ flow: 30, return: 25 }), recovery_until: inMinutes(10) });
    expect(state(card)).toBe('recovery');
    // The styles mix the colour from the medium colour.
    expect(wire(card)).toBe('var(--hwt-recovery)');
    expect(card.one('.heater').getAttribute('style')).toBe('--hwt-medium: #ffa726');
    expect(card.all('.heater .run.slow')).toHaveLength(1);
    expect(card.text('.status.recovery')).toBe('Heat Recovery');
    expect(card.one('.status.recovery ha-icon')).toHaveProperty('icon', 'mdi:recycle');
    expect(card.all('.coil-temperature')).toHaveLength(0);
  });

  test('Recovery stops: after its time the heater is idle and the text is gone', async () => {
    vi.useFakeTimers();
    const card = await tank({ recovering: false });
    await card.update({ ...mockTank(), recovery_until: inMinutes(15) });
    expect(state(card)).toBe('recovery');
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(state(card)).toBe('idle');
    expect(card.text('.status.recovery')).toBeNull();
  });

  test('Option off: without a time in the message there is no heat recovery', async () => {
    const card = await tank({ heatBelow: 3 });
    expect(state(card)).toBe('idle');
    expect(card.text('.status.recovery')).toBeNull();
  });

  test('a run ends heat recovery', async () => {
    const card = await mount({ ...mockTank(RUN), recovery_until: inMinutes(10) });
    expect(state(card)).toBe('heating');
    expect(card.text('.status.recovery')).toBeNull();
  });
});

describe('Layers during a heating run', () => {
  test('Run in progress: the hot layer as at the start, the zone at 33.4 C, 122 L', async () => {
    const start = await tank({ f: 0.7 });
    const card = await tank({ f: 0.421, run: 12 });
    for (const height of [0.9, 0.95, 1]) expect(card.water(height)).toBe(start.water(height));
    expect(card.water(0.3)).toBe(at(33.4));
    expect(card.water(0.6)).toBe(at(33.4));
    expect(card.text('.hot-water')).toBe('122 L Hot Water');
  });

  test('Shower during a run: a smaller hot layer, and the zone keeps the heat of the run', () => {
    const before = mockTank({ f: 0.421, run: 12 });
    const after = mockTank({ f: 0.5, run: 12 });
    const mean = (profile: readonly number[]): number => profile.reduce((a, b) => a + b, 0) / profile.length;
    const withoutZone = (f: number): number => mean(mockTank({ f: f + 12 / 43 }).layers.profile);
    expect(mean(after.layers.profile) - withoutZone(0.5)).toBeCloseTo(12, 0);
    expect(mean(before.layers.profile) - withoutZone(0.421)).toBeCloseTo(12, 0);
    const hot = (profile: readonly number[]): number => profile.filter((value) => value > 45).length;
    expect(hot(after.layers.profile)).toBeLessThan(hot(before.layers.profile));
  });

  test('Run ends with a charge: all water above the heater at the new charged temperature', async () => {
    const card = await tank({ f: 0.421, ...RUN });
    await card.update(mockTank({ f: 0, charged: 55 }));
    for (const height of [0.2, 0.5, 1]) expect(card.water(height)).toBe(at(55));
    expect(card.water(0)).toBe(at(14));
  });
});

describe('Water pipes', () => {
  test('No pipes chosen: short straight pipes on the axis of the tank', async () => {
    const card = await tank();
    expect(card.one('.pipe.outlet').getAttribute('d')).toBe('M150 66V12');
    expect(card.one('.pipe.inlet').getAttribute('d')).toBe('M150 348V294');
  });

  test('Bent pipes: both bend to the right, and the flow follows the bends', async () => {
    const card = await tank({ showerRunning: true }, { pipes: 'bent' });
    const { outlet, inlet } = pipeShapes('bent');
    expect(outlet).toContain('Q150 20 164 20H252');
    expect(inlet).toContain('M270 340H164Q150 340');
    expect(card.all('.flow').map((path) => path.getAttribute('d'))).toEqual([outlet, inlet]);
  });
});

describe('Tank layers', () => {
  test('Just after a charge: cold up to 10 %, charged from 20 %, the middle at 15 %', async () => {
    const card = await tank({ f: 0 });
    expect(card.water(0.1)).toBe(at(14));
    expect(card.water(0.1125)).not.toBe(at(14));
    expect(card.water(0.15)).toBe(at(35.5));
    expect(card.water(0.1875)).not.toBe(at(57));
    expect(card.water(0.2)).toBe(at(57));
  });

  test('Little water used: the thermocline from 10 % to 40 %', async () => {
    const card = await tank({ f: 0.1 });
    expect(card.water(0.1)).toBe(at(14));
    expect(card.water(0.25)).toBe(at(35.5));
    expect(card.water(0.3875)).not.toBe(at(57));
    expect(card.water(0.4)).toBe(at(57));
  });

  test('Half used tank: the thermocline from 37.5 % to 72.5 %, 128 L above its middle', async () => {
    const card = await tank({ f: 0.4 });
    expect(card.water(0.375)).toBe(at(14));
    expect(card.water(0.3875)).not.toBe(at(14));
    expect(card.water(0.55)).toBe(at(35.5));
    expect(card.water(0.7125)).not.toBe(at(57));
    expect(card.water(0.725)).toBe(at(57));
    expect(card.text('.hot-water')).toBe('128 L Hot Water');
  });

  test('Out of hot water: tank and outlet at the cold water temperature, 0 L', async () => {
    const card = await tank({ f: 0.85, sensor: 14 });
    expect(new Set(stops(card, 'water'))).toEqual(new Set([at(14)]));
    expect(card.one('.pipe.outlet').getAttribute('stroke')).toBe(at(14));
    expect(card.one('.arrow').getAttribute('fill')).toBe(at(14));
    expect(card.text('.hot-water')).toBe('0 L Hot Water');
  });

  test('Usable fraction learned: the middle of the thermocline from 15 % to 20 %', async () => {
    const card = await tank({ f: 0 });
    expect(card.water(0.15)).toBe(at(35.5));
    await card.update(mockTank({ f: 0, usable: 0.8 }));
    expect(card.water(0.2)).toBe(at(35.5));
  });
});

describe('Lukewarm water', () => {
  test('water at 25 C is drawn in a clear yellow, and in the yellow of an own medium colour', async () => {
    const message = mockTank();
    const layers = { ...message.layers, profile: message.layers.profile.map(() => 25) };
    const card = await mount({ ...message, layers });
    expect(card.water(0.5)).toBe('#ffd54f');
    const own = await mount({ ...message, layers }, { colors: { ...colors, medium: '#8e24aa' } });
    expect(own.water(0.5)).toBe('#bf3d9e');
  });
});

describe('Temperature labels', () => {
  const labels = (card: Mounted): (string | null)[] => [card.text('.label.top'), card.text('.label.bottom')];

  test('Almost empty: 57 C at the top', async () => {
    expect(labels(await tank({ f: 0.84 }))[0]).toBe('57 °C Top');
  });

  test('Empty: both labels 14 C', async () => {
    expect(labels(await tank({ f: 0.85 }))).toEqual(['14 °C Top', '14 °C Bottom']);
  });

  test('Empty with heat below the hot layer: 27 C at the top, cold at the bottom', async () => {
    // The zone covers 85 % of the height, so 13 K above the cold water holds 11.05 K of heat.
    expect(labels(await tank({ f: 0.85, heatBelow: 11.05 }))).toEqual(['27 °C Top', '14 °C Bottom']);
  });
});

describe('Tank sensor marker', () => {
  const circle = (card: Mounted): SVGElement => card.one<SVGElement>('.marker circle');

  test('Sensor reading: a marker at 58 % with 54.0 C, and nothing else is marked as measured', async () => {
    const card = await tank();
    expect(Number(circle(card).getAttribute('cy'))).toBeCloseTo(yOfHeight(0.58));
    expect(card.text('.label.sensor')).toBe('54.0 °C Sensor');
    expect(card.all('.measured')).toHaveLength(1);
    expect(card.all('.label').filter((label) => label.textContent.includes('Sensor'))).toHaveLength(1);
  });

  test('Sensor height changed: the marker moves to 40 %', async () => {
    const card = await tank();
    await card.update(mockTank({ sensorHeight: 0.4 }));
    expect(Number(circle(card).getAttribute('cy'))).toBeCloseTo(yOfHeight(0.4));
  });

  test('Sensor unavailable: a hollow marker in its place without a value, the layers as estimated', async () => {
    const known = await tank();
    const card = await tank({ sensor: null });
    expect(circle(card).getAttribute('class')).toBe('hollow');
    expect(circle(card).getAttribute('cy')).toBe(circle(known).getAttribute('cy'));
    expect(card.text('.label.sensor')).toBe('N/A Sensor');
    expect(stops(card, 'water')).toEqual(stops(known, 'water'));
  });
});

describe('Heat below the hot layer', () => {
  test('Heat outside a heating run: 25.1 C up to the thermocline, 14 C below, 1.0 kWh, same litres', async () => {
    const without = await tank();
    const card = await tank({ heatBelow: 3 });
    expect(card.water(0.25)).toBe(at(25.1));
    expect(card.water(0.4)).toBe(at(25.1));
    expect(card.water(0)).toBe(at(14));
    expect(card.text('.status.heat-below')).toBe('+1.0 kWh Not Hot Yet');
    for (const figure of ['.minutes', '.shower-water', '.hot-water'])
      expect(card.text(figure)).toBe(without.text(figure));
  });

  test('Much heat: the zone at 45.2 C, the top still at 57 C', async () => {
    const card = await tank({ heatBelow: 11 });
    expect(card.water(0.25)).toBe(at(45.2));
    expect(card.water(1)).toBe(at(57));
  });

  test('Tank filled with heat: all water above the heater at the charged temperature', async () => {
    const card = await tank({ heatBelow: 40 });
    for (const height of [0.2, 0.4, 0.7, 1]) expect(card.water(height)).toBe(at(57));
  });

  test('the text starts at 0.1 kWh', async () => {
    const below = await mount({ ...mockTank(), heat_below: 0.09 });
    expect(below.text('.status.heat-below')).toBeNull();
    const from = await mount({ ...mockTank(), heat_below: 0.1 });
    expect(from.text('.status.heat-below')).toBe('+0.1 kWh Not Hot Yet');
  });

  test('in a run it comes on top of the heat of the run: a zone at 38.7 C', async () => {
    // 3 K below the hot layer and 12 K of the run, with a model cold fraction of 0.40: model.py gives 38.7 C.
    const card = await tank({ f: 0.4, heatBelow: 3, run: 12 });
    expect(card.water(0.3)).toBe(at(38.7));
  });

  test('None: the cold layer at the cold water temperature and no text', async () => {
    const card = await tank({ heatBelow: 0 });
    for (const height of [0, 0.2, 0.375]) expect(card.water(height)).toBe(at(14));
    expect(card.text('.status.heat-below')).toBeNull();
  });
});

describe('Redrawing', () => {
  test('a card that comes back to the page shows what ended while it was away', async () => {
    vi.useFakeTimers();
    const card = await mount({ ...mockTank(), shower_until: inMinutes(1) });
    card.card.remove();
    await vi.advanceTimersByTimeAsync(120_000);
    document.body.append(card.card);
    await card.card.updateComplete;
    expect(card.all('.flow')).toHaveLength(0);
  });

  test('the earlier of two end times comes first', async () => {
    vi.useFakeTimers();
    const card = await mount({ ...mockTank(), shower_until: inMinutes(0.25), recovery_until: inMinutes(0.75) });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(card.all('.flow')).toHaveLength(0);
    expect(state(card)).toBe('recovery');
  });

  test('an end time far ahead, as with a device clock far behind, waits at most a minute at a time', async () => {
    vi.useFakeTimers();
    const wait = vi.spyOn(globalThis, 'setTimeout');
    const card = await mount({ ...mockTank(), shower_until: inMinutes(60 * 24 * 100) });
    expect(wait.mock.calls.at(-1)?.[1]).toBeLessThanOrEqual(60_000);
    const render = vi.spyOn(card.card, 'render');
    await vi.advanceTimersByTimeAsync(180_000);
    // It wakes each minute, finds nothing to change and does not draw.
    expect(render).not.toHaveBeenCalled();
    expect(Math.max(...wait.mock.calls.map((call) => call[1] ?? 0))).toBeLessThanOrEqual(60_000);
    expect(vi.getTimerCount()).toBe(1);
    wait.mockRestore();
  });

  test('a new hass with the same locale and config does not draw again, another one does', async () => {
    const hass: HassLike = { ...METRIC };
    const card = await mount(mockTank(), {}, hass);
    const render = vi.spyOn(card.card, 'render');
    const set = async (next: HassLike): Promise<void> => {
      card.card.hass = next;
      await card.card.updateComplete;
    };
    await set({ ...hass });
    expect(render).not.toHaveBeenCalled();
    await set({ ...hass, locale: { ...hass.locale, number_format: 'decimal_comma' } });
    expect(render).toHaveBeenCalledTimes(1);
    expect(card.text('.label.sensor')).toBe('54,0 °C Sensor');
    await set({ ...hass, config: { unit_system: { temperature: '°F', volume: 'gal' } } });
    expect(card.text('.hot-water')).toBe('34 gal Hot Water');
  });

  test('the start time gets its weekday at midnight, without a new message', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T23:58:30') });
    const card = await mount(mockTank({ since: '2026-12-26T13:05:00' }));
    const render = vi.spyOn(card.card, 'render');
    expect(card.text('.since')).toBe('Since 13:05');
    await vi.advanceTimersByTimeAsync(89_000);
    expect(render).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(card.text('.since')).toBe('Since Sat 13:05');
    expect(render).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(render).toHaveBeenCalledTimes(1);
  });

  test('an end time that passes while the card draws still ends what it shows', async () => {
    vi.useFakeTimers();
    const card = await mount(mockTank());
    const element = card.card;
    const render = element.render.bind(element);
    // The clock moves past the end of the draw session between the drawing and the planning of the next one.
    vi.spyOn(element, 'render').mockImplementationOnce(() => {
      const drawn = render();
      vi.setSystemTime(Date.now() + 2_000);
      return drawn;
    });
    await card.update({ ...mockTank(), shower_until: new Date(Date.now() + 1_000).toISOString() });
    expect(card.all('.flow')).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(card.all('.flow')).toHaveLength(0);
  });

  test('a card without values keeps no timer', async () => {
    vi.useFakeTimers();
    await mount({ status: 'waiting' });
    expect(vi.getTimerCount()).toBe(0);
  });

  test('an end time is drawn also when a new hass arrives at the same moment', async () => {
    vi.useFakeTimers();
    const card = await mount({ ...mockTank(), shower_until: inMinutes(1) });
    vi.advanceTimersByTime(61_000);
    card.card.hass = { ...METRIC };
    await card.card.updateComplete;
    expect(card.all('.flow')).toHaveLength(0);
  });
});

describe('Activity', () => {
  test('Heating run: the coil or the element is lit, and the card says that the tank is heating', async () => {
    for (const heater of ['coil', 'element'] as const) {
      const card = await tank(RUN, { heater });
      expect(state(card)).toBe('heating');
      expect(card.all('.heater .glow')).toHaveLength(1);
      expect(card.text('.status.heating')).toBe('Heating');
    }
  });

  test('Flow and return known: the coil from 50 C at its top to 42 C at its bottom, with both values', async () => {
    const card = await tank(RUN);
    const gradient = card.one('linearGradient[id$="-coil"]');
    expect(wire(card)).toBe(`url(#${gradient.id})`);
    expect(Number(gradient.getAttribute('y1'))).toBeLessThan(Number(gradient.getAttribute('y2')));
    expect(stops(card, 'coil')[0]).toBe(at(50));
    expect(stops(card, 'coil').at(-1)).toBe(at(42));
    // The word before the number is for screen readers only.
    expect(card.text('.flow-temperature')).toBe('flow 50°');
    expect(card.text('.return-temperature')).toBe('return 42°');
    expect(card.text('.flow-temperature .hidden')).toBe('flow');
  });

  test('Flow through the coil: dashes along the path from the top entry to the bottom exit', async () => {
    const card = await tank(RUN);
    const shape = heaterShape('coil', 0.15);
    const path = card.one('.heater .run').getAttribute('d');
    expect(path).toBe(shape.path);
    expect(path?.startsWith(`M227 ${String(shape.top)}`)).toBe(true);
    expect(path?.endsWith('H227')).toBe(true);
    expect(shape.top).toBeLessThan(shape.bottom);
  });

  test('Element during a heating run: lit, without a flow', async () => {
    const card = await tank(RUN, { heater: 'element' });
    expect(state(card)).toBe('heating');
    expect(wire(card)).toBe(colors.medium);
    expect(card.all('.heater .run')).toHaveLength(0);
    expect(card.all('.coil-temperature')).toHaveLength(0);
  });

  test('Flow and return not known: the medium colour and no temperatures', async () => {
    const card = await tank({ ...RUN, flow: null, return: null });
    expect(wire(card)).toBe(colors.medium);
    expect(card.all('linearGradient[id$="-coil"]')).toHaveLength(0);
    expect(card.all('.coil-temperature')).toHaveLength(0);
  });

  test('Water stops during a shower: the flow ends at the end of the draw session', async () => {
    vi.useFakeTimers();
    // The last water was drawn now, and the session gap is 60 s.
    const card = await mount({ ...mockTank(), shower_until: inMinutes(1) });
    expect(card.all('.flow')).toHaveLength(2);
    expect(card.text('.status.shower')).toBe('Shower Running');
    await vi.advanceTimersByTimeAsync(62_000);
    expect(card.all('.flow')).toHaveLength(0);
    expect(card.text('.status.shower')).toBeNull();
  });

  test('Tap outside a shower: no flow at the outlet', async () => {
    const card = await tank({ showerRunning: false });
    expect(card.all('.flow')).toHaveLength(0);
  });

  test('a card that left the page keeps no timer', async () => {
    vi.useFakeTimers();
    const card = await mount({ ...mockTank(), shower_until: inMinutes(1) });
    card.card.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('several cards on a page', () => {
  test('share no id, and each drawing refers to its own', async () => {
    const cards = [await tank(RUN), await tank(RUN, { heating_effect: 'patches' })];
    const ids = cards.flatMap((card) => card.all('[id]').map((element) => element.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const card of cards) {
      const own = card.all('[id]').map((element) => element.id);
      const references = [...card.root.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
      expect(references.length).toBeGreaterThan(0);
      for (const reference of references) expect(own).toContain(reference);
    }
  });
});

describe('States without data', () => {
  test.each([
    ['waiting', 'Waiting for the first readings of the tank'],
    ['not_loaded', 'The tank is not loaded'],
  ] as const)('%s: an empty tank with the reason, without layers', async (status, reason) => {
    const card = await mount({ status });
    expect(card.text('.reason')).toBe(reason);
    expect(card.all('.hollow-inside')).toHaveLength(1);
    expect(card.all('linearGradient, .water, .heater, .marker, .use')).toHaveLength(0);
  });
});
