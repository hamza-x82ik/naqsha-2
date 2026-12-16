/* Area calculations. */

import type { Layout, Overlap, Room } from '../model/types';
import { OPEN_TYPES } from '../config';

export interface Areas { plot: number; covered: number; open: number; unallocated: number; reliable: boolean }

// Exact area of the union of rectangles (coordinate compression). Used when rooms overlap.
function rectUnionArea(rooms: Room[]): number {
  const xs = [...new Set(rooms.flatMap((r) => [r.x_ft, r.x_ft + r.width_ft]))].sort((a, b) => a - b);
  const ys = [...new Set(rooms.flatMap((r) => [r.y_ft, r.y_ft + r.length_ft]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (rooms.some((r) => cx > r.x_ft && cx < r.x_ft + r.width_ft && cy > r.y_ft && cy < r.y_ft + r.length_ft)) {
        area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      }
    }
  }
  return area;
}

export function calculateAreas(layout: Layout, overlaps: Overlap[]): Areas {
  const plot = layout.plot.width_ft * layout.plot.length_ft;
  let covered = 0, open = 0;
  layout.rooms.forEach((r) => {
    const a = r.width_ft * r.length_ft;
    if (OPEN_TYPES.has(r.type)) open += a; else covered += a;
  });
  const reliable = overlaps.length === 0;
  const allocated = reliable ? covered + open : rectUnionArea(layout.rooms);
  return { plot, covered, open, unallocated: Math.max(0, plot - allocated), reliable };
}
