// Owner's manual test, 17 December 2026: the car blocked the way in from the gate.
// These tests walk through the plan like the walkthrough does, independently of the placement rules.
import { describe, expect, it } from 'vitest';
import { PLAYER_RADIUS, WALL_THICKNESS, BOUNDARY_WALL_THICKNESS } from '../../src/config';
import { computeFurnitureLayout, furnitureNotices, NON_COLLIDING } from '../../src/furniture/placement';
import { frontOpenings, gateRange, mainEntrance } from '../../src/geometry/openings';
import { buildWallSegments } from '../../src/geometry/walls';
import { SAMPLE_LAYOUT } from '../../src/model/sample-layout';
import type { FurnitureItem, Layout, Orientation, Rect } from '../../src/model/types';
import { check, layout, room } from './helpers';

const STEP = 0.25;
const STREET = 4; // feet of street included in front of the plot

/** Everything a visitor can bump into. */
function obstacles(plan: Layout, furniture: FurnitureItem[]): Rect[] {
  const W = plan.plot.width_ft;
  const solid: Rect[] = furniture.filter((i) => !NON_COLLIDING.has(i.kind)).map((i) => i.rect);
  const wall = (o: Orientation, line: number, a: number, b: number, t: number): void => {
    solid.push(o === 'h' ? { x0: a, x1: b, y0: line - t / 2, y1: line + t / 2 } : { x0: line - t / 2, x1: line + t / 2, y0: a, y1: b });
  };
  buildWallSegments(plan).solids.forEach((s) => wall(s.orientation, s.line, s.start, s.end, WALL_THICKNESS));
  let from = 0;
  [...frontOpenings(plan), [W, W]].forEach(([start, end]) => { if (start > from) wall('h', 0, from, start, BOUNDARY_WALL_THICKNESS); from = end; });
  return solid;
}

const isFree = (solid: Rect[], x: number, y: number, radius: number): boolean =>
  !solid.some((q) => x + radius > q.x0 + 1e-6 && x - radius < q.x1 - 1e-6 && y + radius > q.y0 + 1e-6 && y - radius < q.y1 - 1e-6);

/** Can a visitor get in by simply holding "forward" from the gate towards the entrance? */
function walksStraightIn(plan: Layout, furniture: FurnitureItem[]): boolean {
  const solid = obstacles(plan, furniture);
  const gate = gateRange(plan), door = mainEntrance(plan)!;
  const middle = (gate.start + gate.end) / 2;
  // The same starting places as the walkthrough (render3d/walk.js).
  const starts = [1.8, 3.2].flatMap((y) => [0, 1.5, -1.5, 3, -3, 4.5, -4.5].map((dx) => ({ x: middle + dx, y })))
    .filter((p) => p.x > gate.start + 0.4 && p.x < gate.end - 0.4);
  const at = { ...(starts.find((p) => isFree(solid, p.x, p.y, PLAYER_RADIUS)) ?? { x: middle, y: -3 }) };
  const far = Math.hypot(door.x - at.x, door.y - at.y);
  const dx = (door.x - at.x) / far / 10, dy = (door.y - at.y) / far / 10;
  for (let step = 0; step < 800 && at.y < door.y + 1; step++) {
    if (isFree(solid, at.x + dx, at.y, PLAYER_RADIUS)) at.x += dx;
    if (isFree(solid, at.x, at.y + dy, PLAYER_RADIUS)) at.y += dy;
  }
  return at.y >= door.y + 1;
}

/** Which rooms can somebody reach on foot, starting on the street? */
function reachableRooms(plan: Layout, furniture: FurnitureItem[], radius: number): string[] {
  const { width_ft: W, length_ft: L } = plan.plot;
  const solid = obstacles(plan, furniture);

  const columns = Math.floor(W / STEP) + 1, rows = Math.floor((L + STREET) / STEP) + 1;
  const free = (i: number, j: number): boolean => isFree(solid, i * STEP, j * STEP - STREET, radius);
  const seen = new Uint8Array(columns * rows);
  const queue: [number, number][] = [];
  const visit = (i: number, j: number): void => {
    if (i < 0 || j < 0 || i >= columns || j >= rows || seen[j * columns + i] || !free(i, j)) return;
    seen[j * columns + i] = 1;
    queue.push([i, j]);
  };
  for (let i = 0; i < columns; i++) visit(i, 0);
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [i, j] = next;
    visit(i + 1, j); visit(i - 1, j); visit(i, j + 1); visit(i, j - 1);
  }
  const at = [...seen.keys()].filter((n) => seen[n]).map((n) => ({ x: (n % columns) * STEP, y: Math.floor(n / columns) * STEP - STREET }));
  return plan.rooms.filter((r) => at.some((p) => p.x > r.x_ft + 1 && p.x < r.x_ft + r.width_ft - 1 && p.y > r.y_ft + 1 && p.y < r.y_ft + r.length_ft - 1)).map((r) => r.name);
}

/** A porch in front of a lounge, with a drawing room beside it. Doors open onto the porch. */
function porchHome(width: number, depth: number, loungeDoor: number): Layout {
  const W = Math.max(width + 6, 25);
  return layout(W, depth + 9, [
    room('Car Porch', 'carporch', 0, 0, width, depth),
    room('Drawing Room', 'drawing', width, 0, W - width, depth, { wall: 'W', offset_ft: Math.max(0, depth / 2 - 1.5) }),
    room('Lounge', 'lounge', 0, depth, W, 9, { wall: 'N', offset_ft: loungeDoor })
  ]);
}

const furnish = (plan: Layout) => {
  const { layout: checked, flagged } = check(plan, plan.plot.width_ft, plan.plot.length_ft);
  const items = computeFurnitureLayout(checked, flagged);
  return { plan: checked, items, car: items.find((i) => i.kind === 'car'), notices: furnitureNotices(checked, flagged, items) };
};

describe('the way in past the car', () => {
  it('leaves the car out of a 15 × 10 ft porch, where it would shut the gate, and says so', () => {
    const { plan, items, car, notices } = furnish(porchHome(15, 10, 6));
    expect(reachableRooms(plan, items, PLAYER_RADIUS)).toContain('Lounge');
    expect(car).toBeUndefined();
    expect(notices).toEqual([expect.stringContaining('“Car Porch”')]);
  });

  it('parks facing the gate, never across it', () => {
    const { car, notices } = furnish(porchHome(16, 14, 11));
    expect(car?.side).toBe('N');
    expect(notices).toEqual([]);
  });

  it('never blocks the entrance in any porch from 9 to 24 ft wide and 8 to 20 ft deep', () => {
    const blocked: string[] = [];
    let cars = 0;
    for (let width = 9; width <= 24; width++) {
      for (let depth = 8; depth <= 20; depth++) {
        for (const door of [0.5, width / 2 - 1.5, width - 3.5]) {
          const { plan, items, car, notices } = furnish(porchHome(width, depth, door));
          if (car) cars++;
          if (car && car.side !== 'N') blocked.push(`${width} × ${depth}: car across the gate`);
          if (Boolean(car) === notices.length > 0) blocked.push(`${width} × ${depth}: wrong notice`);
          if (reachableRooms(plan, items, PLAYER_RADIUS).length < plan.rooms.length) blocked.push(`${width} × ${depth}, door at ${door}`);
        }
      }
    }
    expect(blocked).toEqual([]);
    expect(cars).toBeGreaterThan(100); // a car is still shown where there is space
  }, 30_000);

  it('lets a visitor walk in from the gate by only holding "forward"', () => {
    const stuck: string[] = [];
    for (let width = 10; width <= 22; width++) {
      for (let depth = 13; depth <= 20; depth++) {
        for (let door = 0.5; door <= width - 3.5; door++) {
          const W = Math.max(25, width + 8);
          const { plan, items } = furnish(layout(W, depth + 12, [
            room('Car Porch', 'carporch', 0, 0, width, depth),
            room('Lawn', 'lawn', width, 0, W - width, depth),
            room('Lounge', 'lounge', 0, depth, W, 12, { wall: 'N', offset_ft: door })
          ]));
          if (!walksStraightIn(plan, items)) stuck.push(`${width} × ${depth}, door at ${door}`);
        }
      }
    }
    expect(stuck).toEqual([]);
  }, 30_000);

  it('keeps a 3 ft opening between the gate posts and the car', () => {
    for (let width = 9; width <= 24; width++) {
      for (let depth = 8; depth <= 20; depth++) {
        const { plan, car } = furnish(porchHome(width, depth, width - 3.5));
        if (!car || car.rect.y0 >= 3) continue;
        const gate = gateRange(plan);
        expect(Math.max(car.rect.x0 - gate.start, gate.end - car.rect.x1), `${width} × ${depth}`).toBeGreaterThanOrEqual(3 - 1e-6);
      }
    }
  });

  it('keeps the way open to a lawn that leads to the front door', () => {
    const plan = layout(25, 40, [
      room('Car Porch', 'carporch', 0, 0, 14, 10),
      room('Lawn', 'lawn', 14, 0, 11, 15),
      room('Store', 'store', 0, 10, 14, 5, { wall: 'E', offset_ft: 1 }),
      room('Lounge', 'lounge', 0, 15, 25, 25, { wall: 'N', offset_ft: 18 })
    ]);
    const { plan: checked, items } = furnish(plan);
    expect(reachableRooms(checked, items, PLAYER_RADIUS)).toEqual(expect.arrayContaining(['Lawn', 'Lounge']));
  });

  it('still shows the car in the sample, with no notice', () => {
    const { car, notices } = furnish(structuredClone(SAMPLE_LAYOUT));
    expect(car).toBeDefined();
    expect(notices).toEqual([]);
  });
});
