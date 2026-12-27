import { describe, expect, test } from 'vitest';
import { lukewarmColor, waterColor } from '../src/lib/colors';
import { DEFAULT_OPTIONS } from '../src/types';

const { colors } = DEFAULT_OPTIONS;

describe('the colour of water', () => {
  test('constant outside 10-60 C', () => {
    expect([waterColor(5, colors), waterColor(10, colors)]).toEqual([colors.cold, colors.cold]);
    expect([waterColor(60, colors), waterColor(75, colors)]).toEqual([colors.hot, colors.hot]);
  });

  test('Own medium colour: water at 38 C has it, 10 C and 60 C keep the default blue and red', () => {
    const own = { ...colors, medium: '#00ff00' };
    expect(waterColor(38, own)).toBe('#00ff00');
    expect(waterColor(10, own)).toBe(DEFAULT_OPTIONS.colors.cold);
    expect(waterColor(60, own)).toBe(DEFAULT_OPTIONS.colors.hot);
  });

  test('blended in OKLab between two points', () => {
    expect(waterColor(20, colors)).toBe(`color-mix(in oklab, #ffd54f 50%, ${colors.cold})`);
  });

  test('Lukewarm water: a clear yellow at 25 C, the default blue up to 15 C', () => {
    expect(waterColor(14, colors)).toBe('#039be5');
    expect(waterColor(15, colors)).toBe('#039be5');
    expect(waterColor(16, colors)).not.toBe('#039be5');
    expect(waterColor(25, colors)).toBe('#ffd54f');
    expect(waterColor(33, colors)).toBe('color-mix(in oklab, #ffa726 61.5%, #ffd54f)');
    expect(waterColor(38, colors)).toBe('#ffa726');
  });

  test("the yellow follows a user's own medium colour", () => {
    const own = { ...colors, medium: '#8e24aa' };
    expect(waterColor(14, own)).toBe('#039be5');
    expect(waterColor(25, own)).toBe('#bf3d9e');
    expect(waterColor(33, own)).toBe('color-mix(in oklab, #8e24aa 61.5%, #bf3d9e)');
  });

  test('the lukewarm colour of any hex colour is a hex colour, also outside the colours of a screen', () => {
    for (const medium of ['#ffffff', '#000000', '#00ff00', '#0000ff', '#FFA726']) {
      expect(lukewarmColor(medium)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  test('Low charge: 45 C is between the medium and the hot colour', () => {
    expect(waterColor(45, colors)).toBe(`color-mix(in oklab, ${colors.hot} 31.8%, ${colors.medium})`);
  });
});
