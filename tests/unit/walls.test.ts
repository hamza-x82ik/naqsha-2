// Audit bugs B6 (open corridors), B7 (joined corridors) and B8 (split shared walls).
import { describe, expect, it } from 'vitest';
import { buildWallSegments } from '../../src/geometry/walls';
import type { Layout, Orientation } from '../../src/model/types';
import { check, layout, room } from './helpers';

const wallLengthOn = (plan: Layout, orientation: Orientation, line: number, from: number, to: number): number =>
  buildWallSegments(plan).solids
    .filter((s) => s.orientation === orientation && Math.abs(s.line - line) < 0.005)
    .reduce((sum, s) => sum + Math.max(0, Math.min(s.end, to) - Math.max(s.start, from)), 0);

describe('corridor walls', () => {
  it('closes a corridor beside a lawn, leaving only its door open (B6)', () => {
    const plan = layout(20, 30, [
      room('Lawn', 'lawn', 0, 0, 20, 10),
      room('Hall', 'corridor', 0, 10, 5, 20, { wall: 'N', offset_ft: 1 }),
      room('Lounge', 'lounge', 5, 10, 15, 20, { wall: 'W', offset_ft: 5 })
    ]);
    expect(wallLengthOn(plan, 'h', 10, 0, 5)).toBeCloseTo(2);
  });

  it('keeps joined corridors open to each other and links them (B7)', () => {
    const plan = layout(20, 30, [
      room('Porch', 'carporch', 0, 0, 20, 10),
      room('Hall', 'corridor', 0, 10, 5, 20, { wall: 'N', offset_ft: 1 }),
      room('Side Hall', 'corridor', 5, 10, 15, 5),
      room('Lounge', 'lounge', 5, 15, 15, 15, { wall: 'N', offset_ft: 3 })
    ]);
    expect(wallLengthOn(plan, 'v', 5, 10, 15)).toBe(0);
    expect(wallLengthOn(plan, 'v', 5, 15, 30)).toBeCloseTo(15);
    expect(check(plan, 20, 30).warnings.filter((w) => w.includes('may not be reachable'))).toEqual([]);
  });
});

describe('shared walls (B8)', () => {
  it('builds one wall, not two, when sizes have repeating decimals', () => {
    const third = 10 / 3;
    const { layout: plan } = check(layout(10, 20, [0, 1, 2].map((i) => room(`Store ${i}`, 'store', i * third, 0, third, 20, { wall: 'N', offset_ft: 0 }))), 10, 20);
    const inner = new Set(buildWallSegments(plan).solids.filter((s) => s.orientation === 'v' && s.line > 0.5 && s.line < 9.5).map((s) => s.line));
    expect([...inner].sort()).toEqual([3.33, 6.67]);
    plan.rooms.slice(1).forEach((r, i) => expect(plan.rooms[i].x_ft + plan.rooms[i].width_ft).toBeCloseTo(r.x_ft, 6));
  });

  it('joins room edges that miss each other by a hair, but keeps real gaps', () => {
    const near = check(layout(20, 20, [room('A', 'lounge', 0, 0, 10, 20), room('B', 'bedroom', 10.02, 0, 9.98, 20)]), 20, 20).layout;
    expect(near.rooms[0].width_ft).toBeCloseTo(near.rooms[1].x_ft, 6);
    const apart = check(layout(20, 20, [room('A', 'lounge', 0, 0, 10, 20), room('B', 'bedroom', 10.5, 0, 9.5, 20)]), 20, 20).layout;
    expect(apart.rooms[1].x_ft).toBe(10.5);
  });
});
