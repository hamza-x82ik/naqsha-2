// Audit bug B3: the front gate and boundary wall must never block the way in.
import { describe, expect, it } from 'vitest';
import { gateRange } from '../../src/geometry/openings';
import { check, layout, room } from './helpers';

const unreachable = (warnings: string[]): string[] => warnings.filter((w) => w.includes('may not be reachable'));

describe('front gate', () => {
  it('opens at a street-facing door when there is no porch or lawn', () => {
    const plan = layout(30, 30, [room('Lounge', 'lounge', 0, 0, 30, 30, { wall: 'N', offset_ft: 2 })]);
    const gate = gateRange(plan);
    expect(gate.start).toBeLessThanOrEqual(2);
    expect(gate.end).toBeGreaterThanOrEqual(5);
  });

  it('opens into the lawn when the plot centre is blocked by a house room', () => {
    const plan = layout(30, 40, [
      room('Lawn', 'lawn', 0, 0, 10, 12),
      room('Drawing', 'drawing', 10, 0, 20, 12, { wall: 'W', offset_ft: 4 }),
      room('Lounge', 'lounge', 0, 12, 30, 28, { wall: 'N', offset_ft: 2 })
    ]);
    const gate = gateRange(plan);
    expect(gate.start).toBeGreaterThanOrEqual(0);
    expect(gate.end).toBeLessThanOrEqual(10);
    expect(unreachable(check(plan, 30, 40).warnings)).toEqual([]);
  });

  it('keeps the porch gate, and the centre gate in front of a full-width lawn', () => {
    expect(gateRange(layout(25, 45, [room('Porch', 'carporch', 12, 0, 13, 15)]))).toEqual({ start: 13, end: 24 });
    expect(gateRange(layout(30, 40, [room('Lawn', 'lawn', 0, 0, 30, 10)]))).toEqual({ start: 13, end: 17 });
  });

  it('reports a front garden that has no opening to the street', () => {
    const plan = layout(40, 40, [
      room('Porch', 'carporch', 0, 0, 12, 15),
      room('Drawing', 'drawing', 12, 0, 16, 15, { wall: 'W', offset_ft: 5 }),
      room('Side Lawn', 'lawn', 28, 0, 12, 15)
    ]);
    expect(unreachable(check(plan, 40, 40).warnings).join()).toContain('Side Lawn');
  });
});
