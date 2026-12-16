/* Finds out whether a walkway of a given width can get past an obstacle. */

import type { Rect } from '../model/types';
import { EPS } from '../config';

const inside = (r: Rect, x: number, y: number): boolean => x >= r.x0 - EPS && x <= r.x1 + EPS && y >= r.y0 - EPS && y <= r.y1 + EPS;

/**
 * Can a square of size `width` slide from `from` to `to` inside `area` without touching
 * `obstacle`? `from` and `to` are the allowed positions of the square's CENTRE.
 * Only positions lined up with an edge matter, so a handful of points gives an exact answer.
 */
export function hasClearPath(area: Rect, obstacle: Rect, from: Rect, to: Rect, width: number): boolean {
  const h = width / 2;
  const range = { x0: area.x0 + h, x1: area.x1 - h, y0: area.y0 + h, y1: area.y1 - h };
  const lines = (lo: number, hi: number, values: number[]): number[] =>
    [...new Set([lo, hi, ...values])].filter((v) => v >= lo - EPS && v <= hi + EPS).sort((a, b) => a - b);
  const xs = lines(range.x0, range.x1, [obstacle.x0 - h, obstacle.x1 + h, from.x0, from.x1, to.x0, to.x1]);
  const ys = lines(range.y0, range.y1, [obstacle.y0 - h, obstacle.y1 + h, from.y0, from.y1, to.y0, to.y1]);
  // The area swept while sliding between two neighbouring points must miss the obstacle.
  const free = (i: number, j: number, a: number, b: number): boolean =>
    Math.max(xs[i], xs[a]) + h <= obstacle.x0 + EPS || Math.min(xs[i], xs[a]) - h >= obstacle.x1 - EPS ||
    Math.max(ys[j], ys[b]) + h <= obstacle.y0 + EPS || Math.min(ys[j], ys[b]) - h >= obstacle.y1 - EPS;

  const queue = xs.flatMap((x, i) => ys.flatMap((y, j) => (inside(from, x, y) && free(i, j, i, j) ? [[i, j]] : [])));
  const seen = new Set(queue.map(([i, j]) => `${i},${j}`));
  for (let at = queue.pop(); at; at = queue.pop()) {
    const [i, j] = at;
    if (inside(to, xs[i], ys[j])) return true;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= xs.length || b >= ys.length || seen.has(`${a},${b}`) || !free(i, j, a, b)) continue;
      seen.add(`${a},${b}`);
      queue.push([a, b]);
    }
  }
  return false;
}
