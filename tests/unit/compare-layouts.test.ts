// Audit bug B1: every difference in an AI edit must be shown to the user.
import { describe, expect, it } from 'vitest';
import { SAMPLE_LAYOUT } from '../../src/model/sample-layout';
import type { Layout } from '../../src/model/types';
import { compareLayouts, hasChanges } from '../../src/rules/compare-layouts';
import { layout, room } from './helpers';

const edited = (change: (plan: Layout) => void): Layout => { const copy = structuredClone(SAMPLE_LAYOUT); change(copy); return copy; };

describe('compareLayouts', () => {
  it('finds nothing when nothing changed, even if rooms are listed in another order', () => {
    const result = compareLayouts(SAMPLE_LAYOUT, edited((p) => { p.rooms.reverse(); }));
    expect(hasChanges(result)).toBe(false);
    expect(result.unchanged).toBe(SAMPLE_LAYOUT.rooms.length);
  });

  it('lists a silently deleted room', () => {
    const gone = SAMPLE_LAYOUT.rooms[3].name;
    const result = compareLayouts(SAMPLE_LAYOUT, edited((p) => { p.rooms.splice(3, 1); }));
    expect(result.removed.map((r) => r.name)).toEqual([gone]);
    expect(result.added).toEqual([]);
  });

  it('describes size, position, type and door changes', () => {
    const before = layout(30, 30, [room('Store', 'store', 5, 5, 10, 10, { wall: 'N', offset_ft: 2 })]);
    const after = layout(30, 30, [room('store ', 'bedroom', 2, 8, 12, 10, { wall: 'E', offset_ft: 2 })]);
    expect(compareLayouts(before, after).changed[0].details).toEqual([
      'Renamed from “Store”', 'Type: Store → Bedroom', 'Size: 10 × 10 ft → 12 × 10 ft',
      'Moved: 3 ft left, 3 ft towards the rear', 'Door: front wall, 2 ft along → right wall, 2 ft along'
    ]);
  });

  it('recognises a renamed room instead of reporting one removed and one added', () => {
    const result = compareLayouts(SAMPLE_LAYOUT, edited((p) => { p.rooms[2].name = 'Family Room'; }));
    expect([result.added.length, result.removed.length, result.changed.length]).toEqual([0, 0, 1]);
  });

  it('matches rooms that share a name to the nearest one', () => {
    const before = layout(30, 10, [room('Bath', 'bathroom', 0, 0, 5, 10), room('Bath', 'bathroom', 20, 0, 5, 10)]);
    const after = layout(30, 10, [room('Bath', 'bathroom', 20, 0, 6, 10), room('Bath', 'bathroom', 0, 0, 5, 10)]);
    const result = compareLayouts(before, after);
    expect(result.unchanged).toBe(1);
    expect(result.changed[0].details).toEqual(['Size: 5 × 10 ft → 6 × 10 ft']);
  });
});
