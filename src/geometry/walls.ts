/* Shared-wall builder used by both the 2D plan and the 3D model. */

import type { Layout, Orientation, Room, WallSegment } from '../model/types';
import { EPS, OPEN_TYPES } from '../config';
import { mergeIntervals, subtractInterval } from './intervals';
import type { Interval } from './intervals';
import { doorSegment } from './openings';

/** The parts of a corridor edge that need a wall: everywhere except where another
    corridor continues on the other side. */
function corridorWall(corridor: Room, others: Room[], o: Orientation, line: number, a: number, b: number, isLowEdge: boolean): Interval[] {
  let pieces: Interval[] = [[a, b]];
  others.forEach((c) => {
    if (c === corridor) return;
    const [lo, hi] = o === 'h' ? [c.y_ft, c.y_ft + c.length_ft] : [c.x_ft, c.x_ft + c.width_ft];
    const continues = isLowEdge ? (lo < line - EPS && hi > line - EPS) : (hi > line + EPS && lo < line + EPS);
    if (!continues) return;
    pieces = o === 'h' ? subtractInterval(pieces, c.x_ft, c.x_ft + c.width_ft) : subtractInterval(pieces, c.y_ft, c.y_ft + c.length_ft);
  });
  return pieces;
}

/**
 * buildWallSegments(layout)
 * Shared-wall builder used by BOTH the 2D plan and the 3D model.
 * Every enclosed room contributes its four edges as intervals on
 * horizontal (constant y) or vertical (constant x) lines. Intervals on the
 * same line are MERGED, so a wall shared by two rooms is built once (no
 * duplicate coplanar geometry, partial overlaps handled). Door openings of
 * all rooms are then cut out of the merged walls, so a door opens through
 * the shared wall for both neighbours. Open spaces get no walls; joined
 * corridors have no wall between them.
 * Returns { solids, headers } in plot coordinates.
 */
export function buildWallSegments(layout: Layout): { solids: WallSegment[]; headers: WallSegment[] } {
  const lines: Record<Orientation, Map<string, { line: number; intervals: Interval[] }>> = { h: new Map(), v: new Map() };
  const keyOf = (n: number): string => (Math.round(n * 100) / 100).toFixed(2);
  const add = (o: Orientation, line: number, a: number, b: number): void => {
    const k = keyOf(line);
    const entry = lines[o].get(k) ?? { line: Number(k), intervals: [] };
    entry.intervals.push([a, b]);
    lines[o].set(k, entry);
  };
  const corridors = layout.rooms.filter((r) => r.type === 'corridor');

  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const x0 = r.x_ft, y0 = r.y_ft, x1 = r.x_ft + r.width_ft, y1 = r.y_ft + r.length_ft;
    const edges: [Orientation, number, number, number][] = [['h', y0, x0, x1], ['h', y1, x0, x1], ['v', x0, y0, y1], ['v', x1, y0, y1]];
    edges.forEach(([o, line, a, b], i) => {
      const pieces: Interval[] = r.type === 'corridor' ? corridorWall(r, corridors, o, line, a, b, i % 2 === 0) : [[a, b]];
      pieces.forEach(([s, e]) => add(o, line, s, e));
    });
  });

  const openingsByLine: Record<Orientation, Map<string, Interval[]>> = { h: new Map(), v: new Map() };
  layout.rooms.forEach((r) => {
    const seg = doorSegment(r);
    if (!seg) return;
    const k = keyOf(seg.line);
    const list = openingsByLine[seg.orientation].get(k) ?? [];
    list.push([seg.start, seg.end]);
    openingsByLine[seg.orientation].set(k, list);
  });

  const solids: WallSegment[] = [], headers: WallSegment[] = [];
  (['h', 'v'] as const).forEach((o) => {
    lines[o].forEach(({ line, intervals }, k) => {
      const openings = mergeIntervals(openingsByLine[o].get(k) || []);
      mergeIntervals(intervals).forEach(([a, b]) => {
        let pieces: Interval[] = [[a, b]];
        openings.forEach(([s, e]) => {
          pieces = subtractInterval(pieces, s, e);
          const hs = Math.max(a, s), he = Math.min(b, e);
          if (he - hs > 0.1) headers.push({ orientation: o, line, start: hs, end: he });
        });
        pieces.forEach(([s, e]) => {
          if (e - s > 0.05) solids.push({ orientation: o, line, start: s, end: e, capStart: Math.abs(s - a) < EPS, capEnd: Math.abs(e - b) < EPS });
        });
      });
    });
  });
  return { solids, headers };
}
