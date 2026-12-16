// The walkthrough must face a door that people can reach from outside.
import { describe, expect, it } from 'vitest';
import { mainEntrance } from '../../src/geometry/openings';
import { SAMPLE_LAYOUT } from '../../src/model/sample-layout';
import { layout, room } from './helpers';

describe('main entrance', () => {
  it('ignores a door that only opens inside the house', () => {
    const plan = layout(25, 45, [
      room('Car Porch', 'carporch', 0, 0, 15, 10),
      room('Store', 'store', 15, 0, 10, 10, { wall: 'S', offset_ft: 3 }),
      room('TV Lounge', 'lounge', 0, 10, 25, 35, { wall: 'N', offset_ft: 6 })
    ]);
    expect(mainEntrance(plan)).toEqual({ x: 7.5, y: 10 });
  });

  it('prefers the door nearest the street, then the one nearest the gate', () => {
    const plan = layout(30, 40, [
      room('Lawn', 'lawn', 0, 0, 30, 10),
      room('Store', 'store', 0, 10, 10, 10, { wall: 'N', offset_ft: 0 }),
      room('Lounge', 'lounge', 10, 10, 20, 10, { wall: 'N', offset_ft: 4 })
    ]);
    expect(mainEntrance(plan)).toEqual({ x: 15.5, y: 10 });
  });

  it('finds doors on the street, and copes with a home that has no way in', () => {
    expect(mainEntrance(layout(20, 20, [room('Shop', 'other', 0, 0, 20, 20, { wall: 'N', offset_ft: 2 })]))).toEqual({ x: 3.5, y: 0 });
    expect(mainEntrance(layout(20, 20, [room('Shop', 'other', 0, 5, 20, 15)]))).toBeNull();
  });

  it('keeps the same entrance for the sample', () => {
    const lounge = SAMPLE_LAYOUT.rooms.find((r) => r.type === 'lounge')!;
    expect(mainEntrance(SAMPLE_LAYOUT)).toEqual({ x: lounge.x_ft + lounge.door!.offset_ft + 1.5, y: lounge.y_ft });
  });
});
