// Thousands of repeatable random homes, checked against rules that must always hold.
import { describe, expect, it } from 'vitest';
import { OPEN_TYPES } from '../../src/config';
import { computeFurnitureLayout } from '../../src/furniture/placement';
import { calculateAreas } from '../../src/geometry/areas';
import { doorSegment, frontOpenings, gateRange } from '../../src/geometry/openings';
import { buildWallSegments } from '../../src/geometry/walls';
import { ROOM_TYPES } from '../../src/model/types';
import type { Layout, Wall } from '../../src/model/types';
import { compareLayouts, hasChanges } from '../../src/rules/compare-layouts';
import { check } from './helpers';

const HOMES = 3000;

function randomNumbers(seed: number): () => number {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

/** Splits a plot of awkward decimal size into rooms that fill it exactly. */
function randomHome(next: () => number): Layout {
  const W = 10 + next() * 90, L = 10 + next() * 90;
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  const rects = [[0, 0, W, L]];
  for (let k = 0; k < 12; k++) {
    const i = Math.floor(next() * rects.length);
    const [x, y, w, l] = rects[i];
    const f = pick([1 / 3, 0.5, 0.3 + next() * 0.4]);
    if (Math.max(w, l) * Math.min(f, 1 - f) < 3) continue;
    rects.splice(i, 1, ...(w > l ? [[x, y, w * f, l], [x + w * f, y, w * (1 - f), l]] : [[x, y, w, l * f], [x, y + l * f, w, l * (1 - f)]]));
  }
  return {
    plot: { width_ft: W, length_ft: L }, notes: '',
    rooms: rects.map(([x_ft, y_ft, width_ft, length_ft], i) => ({
      name: `Room ${i}`, type: pick(ROOM_TYPES), x_ft, y_ft, width_ft, length_ft,
      door: { wall: pick<Wall>(['N', 'S', 'E', 'W']), offset_ft: next() * 5 }
    }))
  };
}

/** Returns the names of all broken rules. */
function problems(home: Layout): string[] {
  const found: string[] = [];
  const { width_ft: W, length_ft: L } = home.plot;
  const result = check(home, W, L);
  const plan = result.layout;
  if (result.overlaps.length) found.push('rooms that only touch are reported as overlapping');

  const { solids } = buildWallSegments(plan);
  const overlapsBy = (a: { start: number; end: number }, b: { start: number; end: number }): number => Math.min(a.end, b.end) - Math.max(a.start, b.start);
  solids.forEach((s, i) => solids.slice(i + 1).forEach((t) => {
    if (s.orientation === t.orientation && Math.abs(s.line - t.line) < 0.031 && overlapsBy(s, t) > 0.05) found.push('a shared wall is built twice');
  }));

  const gaps = frontOpenings(plan);
  const gate = gateRange(plan);
  if (gate.start < 0 || gate.end > W || gate.end - gate.start < 1) found.push('the gate is outside the plot or too narrow');
  if (solids.some((s) => s.orientation === 'h' && s.line < 0.01 && s.start <= gate.start && s.end >= gate.end)
    && plan.rooms.some((r) => r.y_ft < 0.01 && (OPEN_TYPES.has(r.type) || r.door?.wall === 'N'))) found.push('the gate faces a closed wall although there is a way in');

  plan.rooms.forEach((r) => {
    const door = doorSegment(r);
    if (!door || OPEN_TYPES.has(r.type)) return;
    if (door.wall === 'N' && door.line < 0.01 && !gaps.some(([a, b]) => a <= door.start + 0.01 && b >= door.end - 0.01)) found.push('the boundary wall blocks a street door');
    if (solids.some((s) => s.orientation === door.orientation && Math.abs(s.line - door.line) < 0.005 && overlapsBy(s, door) > 0.02)) found.push('a door is walled up');
  });

  if (Math.abs(calculateAreas(plan, result.overlaps).unallocated) > 2) found.push('room areas do not add up to the plot');
  computeFurnitureLayout(plan, result.flagged); // must not throw
  if (hasChanges(compareLayouts(plan, check(structuredClone(plan), W, L).layout))) found.push('checking a home twice changes it');
  return found;
}

describe('random homes', () => {
  it(`keeps every rule in ${HOMES} homes`, () => {
    const next = randomNumbers(7);
    const broken: Record<string, number> = {};
    const examples: Record<string, Layout> = {};
    for (let i = 0; i < HOMES; i++) {
      const home = randomHome(next);
      problems(home).forEach((p) => { broken[p] = (broken[p] ?? 0) + 1; examples[p] ??= home; });
    }
    expect({ broken, examples }).toEqual({ broken: {}, examples: {} });
  }, 30_000);
});
