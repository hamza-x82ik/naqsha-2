/* Helpers for [start, end] ranges along a wall line. */

import { EPS } from '../config';

export type Interval = [number, number];

export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals.map(([a, b]): Interval => [a, b]).sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  sorted.forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  });
  return out;
}

export function subtractInterval(pieces: Interval[], cutStart: number, cutEnd: number): Interval[] {
  const out: Interval[] = [];
  pieces.forEach(([a, b]) => {
    if (cutEnd <= a + EPS || cutStart >= b - EPS) { out.push([a, b]); return; }
    if (cutStart > a + EPS) out.push([a, cutStart]);
    if (cutEnd < b - EPS) out.push([cutEnd, b]);
  });
  return out;
}
