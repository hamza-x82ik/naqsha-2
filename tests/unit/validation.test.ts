// Audit bug B4: values that are not numbers must never silently become 0 or 1.
import { describe, expect, it } from 'vitest';
import { validateLayout } from '../../src/rules/validate-layout';
import { check, layout, room } from './helpers';

const withX = (x_ft: unknown): unknown => ({
  plot: { width_ft: 20, length_ft: 20 }, notes: '',
  rooms: [{ ...room('Lounge', 'lounge', 0, 0, 20, 10), x_ft }, room('Bed', 'bedroom', 0, 10, 20, 10, { wall: 'N', offset_ft: 2 })]
});

describe('numbers from the AI', () => {
  it.each([[null], [''], [true], [[]], [[5]], [{}], ['abc'], ['0x10'], [undefined], [NaN], [Infinity]])('rejects %j as a coordinate', (bad) => {
    const result = check(withX(bad), 20, 20);
    expect(result.layout.rooms.map((r) => r.name)).toEqual(['Bed']);
    expect(result.errors.join()).toContain('"Lounge" has missing or non-numeric coordinates');
  });

  it('accepts a number written as text, but says so', () => {
    const result = check(withX(' 0.5 '), 20, 20);
    expect(result.layout.rooms[0].x_ft).toBe(0.5);
    expect(result.warnings.join()).toContain('"Lounge" had numbers written as text');
  });

  it('centres a door whose offset is null instead of moving it to 0', () => {
    const plan = layout(20, 20, [room('Bed', 'bedroom', 0, 0, 20, 20)]);
    const result = check({ ...plan, rooms: [{ ...plan.rooms[0], door: { wall: 'N', offset_ft: null } }] }, 20, 20);
    expect(result.layout.rooms[0].door).toEqual({ wall: 'N', offset_ft: 8.5 });
  });

  it('rejects data that is not a layout', () => {
    for (const bad of [null, [], 'x', {}, { plot: {}, rooms: 'none' }, { plot: {}, rooms: [] }]) {
      expect(validateLayout(bad, { width: 20, length: 20 }).renderable).toBe(false);
    }
  });
});
