/* Illustrative furniture, generated locally (the AI never returns furniture).
   Every room gets a list of axis-aligned footprints in plot feet. The same list is
   drawn as 2D symbols and 3D models, so both views agree. Items outside the room,
   in a door zone or overlapping other furniture are rejected. */

import type { DoorSegment, FurnitureItem, Layout, Point, Rect, Room, RoomType, Wall } from '../model/types';
import { EPS, WALL_THICKNESS, OPEN_TYPES } from '../config';
import { hasClearPath } from '../geometry/clear-path';
import { doorSegment, gateRange } from '../geometry/openings';

type PlacedItem = FurnitureItem;
/** An item standing against a wall always knows its position along that wall. */
type WallItem = FurnitureItem & { along: number };
type Extra = Partial<Pick<FurnitureItem, 'along' | 'variant' | 'seats'>>;
interface PlaceOptions { along?: number; corner?: boolean; extra?: Extra }

interface RoomContext {
  room: Room;
  index: number;
  box: Rect;
  zones: Rect[];
  doorSides: Set<Wall>;
  wallOrder: Wall[];
  wallLen: (side: Wall) => number;
  items: PlacedItem[];
  iw: number;
  il: number;
}

// Facing direction (into the room) of an item whose BACK is against a wall.
export const SIDE_FACING: Record<Wall, Point> = { N: { x: 0, y: 1 }, S: { x: 0, y: -1 }, W: { x: 1, y: 0 }, E: { x: -1, y: 0 } };
const OPPOSITE: Record<Wall, Wall> = { N: 'S', S: 'N', W: 'E', E: 'W' };
const PERPENDICULAR: Record<Wall, [Wall, Wall]> = { N: ['W', 'E'], S: ['W', 'E'], W: ['N', 'S'], E: ['N', 'S'] };
const FLAT_KINDS = new Set(['rug', 'stone']);          // lie on the floor; may sit under furniture
export const NON_COLLIDING = new Set(['rug', 'stone', 'shrub']); // walkthrough can pass over / through

// Footprint rectangle of an item. N/S items have their width along x; W/E items along y.
function rectFor(side: Wall, cx: number, cy: number, w: number, d: number): Rect {
  if (side === 'N' || side === 'S') return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - d / 2, y1: cy + d / 2 };
  return { x0: cx - d / 2, x1: cx + d / 2, y0: cy - w / 2, y1: cy + w / 2 };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS;
}

function makeRoomContext(room: Room, index: number, doorSegs: DoorSegment[], gate: { start: number; end: number }): RoomContext {
  const open = OPEN_TYPES.has(room.type);
  const inset = open ? 0.4 : WALL_THICKNESS / 2 + 0.1;
  const x0 = room.x_ft, y0 = room.y_ft, x1 = x0 + room.width_ft, y1 = y0 + room.length_ft;
  const box = { x0: x0 + inset, y0: y0 + inset, x1: x1 - inset, y1: y1 - inset };
  const depth = open ? 2 : 3.5; // how far a door clearance zone reaches into the room
  const zones: Rect[] = [];
  const doorSides = new Set<Wall>();

  // Any door (this room's or a neighbour's) lying on one of this room's edges reserves space.
  doorSegs.forEach((seg) => {
    if (seg.orientation === 'h') {
      if (seg.end <= x0 + EPS || seg.start >= x1 - EPS) return;
      const xa = seg.start - 0.5, xb = seg.end + 0.5;
      if (Math.abs(seg.line - y0) < EPS) { zones.push({ x0: xa, x1: xb, y0, y1: y0 + depth }); doorSides.add('N'); }
      else if (Math.abs(seg.line - y1) < EPS) { zones.push({ x0: xa, x1: xb, y0: y1 - depth, y1 }); doorSides.add('S'); }
    } else {
      if (seg.end <= y0 + EPS || seg.start >= y1 - EPS) return;
      const ya = seg.start - 0.5, yb = seg.end + 0.5;
      if (Math.abs(seg.line - x0) < EPS) { zones.push({ x0, x1: x0 + depth, y0: ya, y1: yb }); doorSides.add('W'); }
      else if (Math.abs(seg.line - x1) < EPS) { zones.push({ x0: x1 - depth, x1, y0: ya, y1: yb }); doorSides.add('E'); }
    }
  });
  // Keep the path from the front gate clear (furnishCarPorch has its own rule for a parked car).
  if (room.type !== 'carporch' && y0 <= EPS && gate.end > x0 && gate.start < x1) {
    zones.push({ x0: gate.start - 0.5, x1: gate.end + 0.5, y0: 0, y1: 3.5 });
    doorSides.add('N');
  }

  const wallLen = (s: Wall): number => (s === 'N' || s === 'S') ? box.x1 - box.x0 : box.y1 - box.y0;
  const ownDoor = room.door ? room.door.wall : null;
  // Prefer: the wall facing the door, then long walls without doors, then door walls.
  const score = (s: Wall): number => (doorSides.has(s) ? 100 : 0) + (ownDoor && s === OPPOSITE[ownDoor] ? -50 : 0) - wallLen(s);
  const wallOrder = (['N', 'S', 'W', 'E'] as Wall[]).sort((a, b) => score(a) - score(b));

  return { room, index, box, zones, doorSides, wallOrder, wallLen, items: [], iw: box.x1 - box.x0, il: box.y1 - box.y0 };
}

// The core rule check used by every placement.
function canPlaceFurniture(ctx: RoomContext, rect: Rect, flat: boolean): boolean {
  const b = ctx.box;
  if (rect.x0 < b.x0 - 1e-6 || rect.y0 < b.y0 - 1e-6 || rect.x1 > b.x1 + 1e-6 || rect.y1 > b.y1 + 1e-6) return false;
  if (flat) return true;
  if (ctx.zones.some((z) => rectsOverlap(z, rect))) return false;
  return !ctx.items.some((it) => !FLAT_KINDS.has(it.kind) && rectsOverlap(it.rect, rect));
}

function wallRange(ctx: RoomContext, side: Wall): [number, number] {
  return (side === 'N' || side === 'S') ? [ctx.box.x0, ctx.box.x1] : [ctx.box.y0, ctx.box.y1];
}

// Centre of an item of depth d pushed against `side` at position `along` on that wall.
function centerAgainst(ctx: RoomContext, side: Wall, along: number, d: number): [number, number] {
  const b = ctx.box;
  if (side === 'N') return [along, b.y0 + d / 2];
  if (side === 'S') return [along, b.y1 - d / 2];
  if (side === 'W') return [b.x0 + d / 2, along];
  return [b.x1 - d / 2, along];
}

function addItem(ctx: RoomContext, kind: string, side: Wall, cx: number, cy: number, w: number, d: number, extra: Extra = {}): PlacedItem {
  const item: PlacedItem = { kind, room: ctx.index, side, cx, cy, w, d, rect: rectFor(side, cx, cy, w, d), ...extra };
  ctx.items.push(item);
  return item;
}

function placeAt(ctx: RoomContext, kind: string, side: Wall, cx: number, cy: number, w: number, d: number, extra: Extra = {}): PlacedItem | null {
  const rect = rectFor(side, cx, cy, w, d);
  return canPlaceFurniture(ctx, rect, FLAT_KINDS.has(kind)) ? addItem(ctx, kind, side, cx, cy, w, d, extra) : null;
}

/**
 * placeAgainstWall(ctx, kind, side, w, d, opts)
 * Slides an item along one wall and keeps the first valid position.
 * opts.along: try only this exact position. opts.corner: prefer corners.
 */
function placeAgainstWall(ctx: RoomContext, kind: string, side: Wall, w: number, d: number, opts: PlaceOptions = {}): WallItem | null {
  if (!(w > 0) || !(d > 0)) return null;
  const [start, end] = wallRange(ctx, side);
  if (end - start < w - 1e-6) return null;
  let candidates: number[];
  if (opts.along !== undefined) {
    candidates = [opts.along];
  } else {
    const mid = (start + end) / 2;
    candidates = [mid, end - w / 2];
    for (let a = start + w / 2; a <= end - w / 2 + 1e-6; a += 0.5) candidates.push(a);
    const gapToCorner = (a: number): number => Math.min(a - w / 2 - start, end - (a + w / 2));
    candidates.sort(opts.corner ? (p, q) => gapToCorner(p) - gapToCorner(q) : (p, q) => Math.abs(p - mid) - Math.abs(q - mid));
  }
  for (const a of candidates) {
    const [cx, cy] = centerAgainst(ctx, side, a, d);
    const rect = rectFor(side, cx, cy, w, d);
    if (canPlaceFurniture(ctx, rect, FLAT_KINDS.has(kind))) return addItem(ctx, kind, side, cx, cy, w, d, { ...(opts.extra || {}), along: a }) as WallItem;
  }
  return null;
}

function placeInCorner(ctx: RoomContext, kind: string, size: number): WallItem | null {
  for (const side of ctx.wallOrder) {
    const item = placeAgainstWall(ctx, kind, side, size, size, { corner: true });
    if (item) return item;
  }
  return null;
}

// Edge of an item facing into the room (used to space sofas and tables).
function frontEdge(item: PlacedItem): number {
  const r = item.rect;
  return { N: r.y1, S: r.y0, W: r.x1, E: r.x0 }[item.side];
}

// ---------- Room furnishers ----------

function furnishBedroom(ctx: RoomContext): void {
  const sizes: [number, number, string][] = Math.min(ctx.iw, ctx.il) >= 9 ? [[5, 6.6, 'double'], [3.5, 6.6, 'single']] : [[3.5, 6.6, 'single']];
  let bed: WallItem | null = null;
  for (const [w, d, variant] of sizes) {
    for (const side of ctx.wallOrder) {
      bed = placeAgainstWall(ctx, 'bed', side, w, d, { extra: { variant } });
      if (bed) break;
    }
    if (bed) break;
  }
  if (bed) {
    // Bedside tables either side of the headboard.
    for (const sign of [-1, 1]) placeAgainstWall(ctx, 'bedside', bed.side, 1.5, 1.4, { along: bed.along + sign * (bed.w / 2 + 0.85) });
    // Small rug at the foot of the bed.
    const f = SIDE_FACING[bed.side];
    placeAt(ctx, 'rug', bed.side, bed.cx + f.x * (bed.d / 2 + 0.6), bed.cy + f.y * (bed.d / 2 + 0.6), bed.w + 1.5, 3);
  }
  for (const side of ctx.wallOrder) {
    if (bed && side === bed.side) continue;
    if (placeAgainstWall(ctx, 'wardrobe', side, 4, 2, { corner: true }) || placeAgainstWall(ctx, 'wardrobe', side, 3, 2, { corner: true })) break;
  }
}

// Lounge (TV + sofa) or drawing room (formal facing sofas + side tables).
function furnishLounge(ctx: RoomContext, formal: boolean): void {
  for (const focusSide of ctx.wallOrder) {
    const seatSide = OPPOSITE[focusSide];
    const across = (focusSide === 'N' || focusSide === 'S') ? ctx.il : ctx.iw;
    if (across < 8.5) continue;
    const mark = ctx.items.length;
    const focusLen = Math.min(formal ? 5.5 : 5, ctx.wallLen(focusSide) - 1);
    const focus = formal
      ? placeAgainstWall(ctx, 'sofa', focusSide, focusLen, 2.8, { extra: { seats: 2 } })
      : placeAgainstWall(ctx, 'tv', focusSide, focusLen, 1.4);
    if (!focus) continue;
    const seatLen = ctx.wallLen(seatSide);
    const sofaW = seatLen >= 8 ? 7 : seatLen >= 6.2 ? 5.5 : 0;
    const seats = sofaW >= 7 ? 3 : 2;
    const sofa = sofaW
      ? (placeAgainstWall(ctx, 'sofa', seatSide, sofaW, 2.9, { along: focus.along, extra: { seats } }) ||
         placeAgainstWall(ctx, 'sofa', seatSide, sofaW, 2.9, { extra: { seats } }))
      : null;
    if (!sofa) { ctx.items.length = mark; continue; } // undo the focus piece and try another wall
    const gap = Math.abs(frontEdge(sofa) - frontEdge(focus));
    if (gap >= 5) {
      const mid = (frontEdge(sofa) + frontEdge(focus)) / 2;
      const horizontal = seatSide === 'N' || seatSide === 'S';
      const cx = horizontal ? sofa.cx : mid;
      const cy = horizontal ? mid : sofa.cy;
      placeAt(ctx, 'rug', seatSide, cx, cy, Math.min(sofa.w + 1, 8), Math.min(gap - 0.6, 5.5));
      placeAt(ctx, 'coffeeTable', seatSide, cx, cy, 3.5, 1.8);
    }
    if (formal) {
      [-1, 1].forEach((sign) => placeAgainstWall(ctx, 'sideTable', seatSide, 1.5, 1.5, { along: sofa.along + sign * (sofa.w / 2 + 0.85) }));
    } else {
      for (const side of PERPENDICULAR[seatSide]) if (placeAgainstWall(ctx, 'armchair', side, 2.6, 2.6)) break;
    }
    placeInCorner(ctx, 'plant', 1.5);
    return;
  }
  // Fallback for awkward rooms: one sofa wherever it fits.
  for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'sofa', side, 5.5, 2.9, { extra: { seats: 2 } })) break;
}

// A run of 2 ft kitchen units along one wall, optionally starting with a fridge at a corner.
function placeCabinetRun(ctx: RoomContext, side: Wall, withFridge: boolean, maxUnits = 8): WallItem[] {
  const [start, end] = wallRange(ctx, side);
  const units: WallItem[] = [];
  let from = start, to = end;
  if (withFridge) {
    const fridge = placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { along: start + 1.25 }) ||
                   placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { along: end - 1.25 });
    if (fridge) { if (fridge.along < (start + end) / 2) from = start + 2.5; else to = end - 2.5; }
  }
  for (let a = from + 1; a + 1 <= to + 1e-6 && units.length < maxUnits; a += 2) {
    const unit = placeAgainstWall(ctx, 'cabinet', side, 2, 2, { along: a, extra: { variant: 'plain' } });
    if (unit) units.push(unit);
  }
  return units;
}

function furnishKitchen(ctx: RoomContext): void {
  const sides = ctx.wallOrder.slice().sort((a, b) => (Number(ctx.doorSides.has(a)) - Number(ctx.doorSides.has(b))) || (ctx.wallLen(b) - ctx.wallLen(a)));
  let main: { side: Wall; units: WallItem[] } | null = null;
  for (const side of sides) {
    const mark = ctx.items.length;
    const units = placeCabinetRun(ctx, side, true);
    if (units.length >= 2) { main = { side, units }; break; }
    ctx.items.length = mark; // roll back and try another wall
  }
  if (!main) {
    for (const side of sides) if (placeAgainstWall(ctx, 'cabinet', side, 2, 2, { extra: { variant: 'stove' } })) return;
    return;
  }
  // No room for the fridge at the run's ends (e.g. doors nearby): try any free corner.
  if (!ctx.items.some((i) => i.kind === 'fridge')) {
    for (const side of sides) if (placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { corner: true })) break;
  }
  // Straight run; becomes L-shaped when the main wall is short.
  if (main.units.length < 4) {
    for (const side of PERPENDICULAR[main.side]) if (placeCabinetRun(ctx, side, false, 3).length) break;
  }
  const n = main.units.length;
  const sink = main.units[Math.floor(n / 2)];
  const stove = main.units[n - 1] !== sink ? main.units[n - 1] : main.units[0];
  sink.variant = 'sink';
  stove.variant = 'stove';
}

function furnishBathroom(ctx: RoomContext): void {
  if (ctx.iw * ctx.il >= 30 && Math.min(ctx.iw, ctx.il) >= 4.5) {
    for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'shower', side, 3, 3, { corner: true })) break;
  }
  for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'toilet', side, 1.7, 2.5, { corner: true })) break;
  for (const side of ctx.wallOrder) {
    if (placeAgainstWall(ctx, 'vanity', side, 2.4, 1.7) || placeAgainstWall(ctx, 'vanity', side, 1.8, 1.4)) break;
  }
}

function furnishStore(ctx: RoomContext): void {
  let count = 0;
  for (const side of ctx.wallOrder) {
    if (count >= 2) break;
    const w = Math.min(4, ctx.wallLen(side) - 0.5);
    if (w >= 2 && placeAgainstWall(ctx, 'shelf', side, w, 1.3)) count++;
  }
}

const CAR = { width: 5.6, length: 12.5 };
const WALKWAY_FT = 3; // clear width kept free for people beside a parked car

interface PorchPaths { from: Rect; exits: Rect[] }

/**
 * The ways people must be able to walk across a porch: from the gate to every house door
 * on its edges, and to a neighbouring lawn that leads to a house door but has no gate.
 * Rectangles hold the allowed positions of the walkway's centre. Returns null if the
 * gate does not open into this porch.
 */
function porchPaths(porch: Room, layout: Layout): PorchPaths | null {
  const h = WALKWAY_FT / 2;
  const x0 = porch.x_ft, y0 = porch.y_ft, x1 = x0 + porch.width_ft, y1 = y0 + porch.length_ft;
  const gate = gateRange(layout);
  const gateIn = (r: Room): number => Math.min(gate.end, r.x_ft + r.width_ft) - Math.max(gate.start, r.x_ft);
  if (y0 > EPS || gateIn(porch) < WALKWAY_FT) return null;
  const from = { x0: Math.max(gate.start, x0) + h, x1: Math.min(gate.end, x1) - h, y0: y0 + h, y1: y0 + h };

  // Centre positions within `reach` of the edge on `side`, between a and b along that edge.
  const atEdge = (side: Wall, a: number, b: number, reach: number): Rect => ({
    N: { x0: a, x1: b, y0, y1: y0 + reach }, S: { x0: a, x1: b, y0: y1 - reach, y1 },
    W: { x0, x1: x0 + reach, y0: a, y1: b }, E: { x0: x1 - reach, x1, y0: a, y1: b }
  })[side];
  const houseDoors = layout.rooms.filter((r) => !OPEN_TYPES.has(r.type)).map(doorSegment).filter((seg) => seg !== null);
  const doorsOn = (r: Room): { side: Wall; seg: DoorSegment }[] => {
    const rx = r.x_ft + r.width_ft, ry = r.y_ft + r.length_ft;
    return houseDoors.flatMap((seg) => {
      const [lo, hi] = seg.orientation === 'h' ? [r.x_ft, rx] : [r.y_ft, ry];
      if (Math.min(seg.end, hi) - Math.max(seg.start, lo) <= EPS) return [];
      const edges: [Wall, number][] = seg.orientation === 'h' ? [['N', r.y_ft], ['S', ry]] : [['W', r.x_ft], ['E', rx]];
      return edges.filter(([, line]) => Math.abs(line - seg.line) < EPS).map(([side]) => ({ side, seg }));
    });
  };
  // A door's own 2 ft landing is already kept free, so the walkway only has to reach it.
  const exits = doorsOn(porch).map(({ side, seg }) => atEdge(side, seg.start, seg.end, h + 2));

  layout.rooms.forEach((r) => {
    if (r === porch || !OPEN_TYPES.has(r.type) || (r.y_ft <= EPS && gateIn(r) >= WALKWAY_FT) || !doorsOn(r).length) return;
    const ya = Math.max(y0, r.y_ft) + h, yb = Math.min(y1, r.y_ft + r.length_ft) - h;
    const xa = Math.max(x0, r.x_ft) + h, xb = Math.min(x1, r.x_ft + r.width_ft) - h;
    if (ya <= yb && Math.abs(r.x_ft - x1) < EPS) exits.push(atEdge('E', ya, yb, h));
    else if (ya <= yb && Math.abs(r.x_ft + r.width_ft - x0) < EPS) exits.push(atEdge('W', ya, yb, h));
    else if (xa <= xb && Math.abs(r.y_ft - y1) < EPS) exits.push(atEdge('S', xa, xb, h));
  });
  return { from, exits };
}

// A compact car facing the gate, with a 3 ft walkway from the gate to every way into the
// house. A car across the gate could not be driven in, so that is never drawn. If no
// position works, the porch stays empty and furnitureNotices() tells the user.
function furnishCarPorch(ctx: RoomContext, layout: Layout): void {
  if (ctx.iw < CAR.width + WALKWAY_FT || ctx.il < CAR.length) return;
  const b = ctx.box, r = ctx.room;
  const rectAt = ([cx, cy]: [number, number]): Rect => rectFor('N', cx, cy, CAR.width, CAR.length);
  const overlapWithZones = (rect: Rect): number => ctx.zones.reduce((sum, z) => sum + Math.max(0, Math.min(rect.x1, z.x1) - Math.max(rect.x0, z.x0)) * Math.max(0, Math.min(rect.y1, z.y1) - Math.max(rect.y0, z.y0) + 6), 0);
  const options = [b.y0 + CAR.length / 2, b.y1 - CAR.length / 2].flatMap((cy) =>
    [b.x0 + CAR.width / 2 + 0.3, b.x1 - CAR.width / 2 - 0.3].map((cx): [number, number] => [cx, cy]));
  // Prefer the side that keeps the door / walkway area most open.
  options.sort((p, q) => overlapWithZones(rectAt(p)) - overlapWithZones(rectAt(q)));
  const area = { x0: r.x_ft, y0: r.y_ft, x1: r.x_ft + r.width_ft, y1: r.y_ft + r.length_ft };
  const paths = porchPaths(r, layout);
  for (const option of options) {
    if (paths && !paths.exits.every((exit) => hasClearPath(area, rectAt(option), paths.from, exit, WALKWAY_FT))) continue;
    if (placeAt(ctx, 'car', 'N', option[0], option[1], CAR.width, CAR.length)) return;
  }
}

function furnishLawn(ctx: RoomContext, layout: Layout): void {
  const b = ctx.box;
  const room = ctx.room;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  if (Math.min(ctx.iw, ctx.il) >= 7) {
    const corners: [number, number][] = [[b.x1 - 1.6, b.y1 - 1.6], [b.x0 + 1.6, b.y1 - 1.6], [b.x1 - 1.6, b.y0 + 1.6], [b.x0 + 1.6, b.y0 + 1.6]];
    for (const [cx, cy] of corners) if (placeAt(ctx, 'tree', 'S', cx, cy, 3, 3)) break;
  }
  // Shrubs along the edges that touch the plot boundary (not along the house).
  const step = 2.2;
  if (room.x_ft <= EPS) for (let y = b.y0 + 0.8; y <= b.y1 - 0.7; y += step) placeAt(ctx, 'shrub', 'S', b.x0 + 0.7, y, 1.4, 1.4);
  if (room.x_ft + room.width_ft >= W - EPS) for (let y = b.y0 + 0.8; y <= b.y1 - 0.7; y += step) placeAt(ctx, 'shrub', 'S', b.x1 - 0.7, y, 1.4, 1.4);
  if (room.y_ft <= EPS) for (let x = b.x0 + 0.8; x <= b.x1 - 0.7; x += step) placeAt(ctx, 'shrub', 'S', x, b.y0 + 0.7, 1.4, 1.4);
  if (room.y_ft + room.length_ft >= L - EPS) for (let x = b.x0 + 0.8; x <= b.x1 - 0.7; x += step) placeAt(ctx, 'shrub', 'S', x, b.y1 - 0.7, 1.4, 1.4);
  // A short stepping-stone path through the middle.
  if (ctx.il >= 6) for (let y = b.y0 + 1.2; y <= b.y1 - 1; y += 2) placeAt(ctx, 'stone', 'S', (b.x0 + b.x1) / 2, y, 1.6, 1.1);
  if (!ctx.items.some((i) => i.kind === 'shrub' || i.kind === 'tree')) { placeInCorner(ctx, 'plant', 1.5); placeInCorner(ctx, 'plant', 1.5); }
}

const FURNISHERS: Partial<Record<RoomType, (ctx: RoomContext, layout: Layout) => void>> = {
  bedroom: furnishBedroom,
  lounge: (ctx) => furnishLounge(ctx, false),
  drawing: (ctx) => furnishLounge(ctx, true),
  kitchen: furnishKitchen,
  bathroom: furnishBathroom,
  store: furnishStore,
  carporch: furnishCarPorch,
  lawn: furnishLawn
  // corridor and other: intentionally left empty (keep circulation clear / use unknown)
};

export function computeFurnitureLayout(layout: Layout, flagged: ReadonlySet<number>): FurnitureItem[] {
  const doorSegs = layout.rooms.filter((r) => !OPEN_TYPES.has(r.type)).map(doorSegment).filter((seg) => seg !== null);
  const gate = gateRange(layout);
  const items: FurnitureItem[] = [];
  layout.rooms.forEach((room, index) => {
    if (flagged.has(index)) return; // overlapping rooms are unreliable: leave them unfurnished
    const ctx = makeRoomContext(room, index, doorSegs, gate);
    const furnish = FURNISHERS[room.type];
    if (furnish) furnish(ctx, layout);
    items.push(...ctx.items);
  });
  return items;
}

/** Tells the user about items that were left out on purpose. */
export function furnitureNotices(layout: Layout, flagged: ReadonlySet<number>, items: readonly FurnitureItem[]): string[] {
  return layout.rooms.flatMap((room, index) => {
    if (room.type !== 'carporch' || flagged.has(index) || items.some((i) => i.kind === 'car' && i.room === index)) return [];
    return [`No car is shown in “${room.name}”: a typical car (${CAR.width} × ${CAR.length} ft) does not fit facing the gate with a clear ${WALKWAY_FT} ft walkway to the entrance.`];
  });
}
