/* Layout validation. Never trust the AI: everything rendered must pass through here. */

import type { Door, Layout, Overlap, PlotSize, Room, RoomType, Validation, Wall } from '../model/types';
import { ROOM_TYPES } from '../model/types';
import { MAX_ROOMS, EPS, OPEN_TYPES, TYPE_LABELS } from '../config';
import { round2, clamp } from '../util';
import { wallLength, doorWidthFor, doorSegment, frontOpenings } from '../geometry/openings';

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null);

/** A real finite number, or plain decimal text (the caller then warns). Anything else is NaN. */
function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  return typeof value === 'string' && /^\s*[-+]?\d+(\.\d+)?\s*$/.test(value) ? Number(value) : NaN;
}

/** Edges closer together than this are one wall (removes rounding differences). */
const SNAP_FT = 0.03;

/** Returns a function that rounds an edge and moves nearly equal edges to one shared position. */
function edgeSnapper(edges: number[], plotSize: number): (edge: number) => number {
  const anchors = [0, plotSize];
  edges.map(round2).sort((a, b) => a - b).forEach((edge) => {
    if (!anchors.some((a) => Math.abs(a - edge) <= SNAP_FT + 1e-9)) anchors.push(edge);
  });
  return (edge) => anchors.find((a) => Math.abs(a - round2(edge)) <= SNAP_FT + 1e-9) ?? round2(edge);
}

const isWall = (value: string): value is Wall => ['N', 'S', 'E', 'W'].includes(value);

function validateDoor(raw: unknown, room: Room, warnings: string[]): Door | null {
  const isOpen = OPEN_TYPES.has(room.type);
  const door = asRecord(raw);
  if (!door) {
    if (!isOpen) warnings.push(`"${room.name}" has no door information, so no opening is drawn.`);
    return null;
  }
  const wall = typeof door.wall === 'string' ? door.wall.trim().toUpperCase() : '';
  if (!isWall(wall)) {
    warnings.push(`"${room.name}" has an invalid door wall ("${String(door.wall).slice(0, 10)}"), so no opening is drawn.`);
    return null;
  }
  const len = wallLength(room, wall);
  const width = doorWidthFor(len);
  const maxOffset = Math.max(0, len - width);
  let offset = toNumber(door.offset_ft);
  if (!Number.isFinite(offset)) {
    offset = maxOffset / 2;
    warnings.push(`"${room.name}" door offset was not a number; the door was centred on its ${wall} wall.`);
  } else if (offset < 0 || offset > maxOffset + EPS) {
    const clamped = clamp(offset, 0, maxOffset);
    if (!isOpen) warnings.push(`"${room.name}" door offset ${round2(offset)} ft did not fit its ${wall} wall and was moved to ${round2(clamped)} ft.`);
    offset = clamped;
  }
  return { wall, offset_ft: round2(offset) };
}

// Axis-aligned rectangle intersection. Touching edges (zero-width intersection) is allowed.
function findRoomOverlaps(rooms: Room[]): Overlap[] {
  const overlaps: Overlap[] = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i], b = rooms[j];
      const ix = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
      const iy = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
      if (ix > EPS && iy > EPS) overlaps.push({ a: i, b: j, area: round2(ix * iy) });
    }
  }
  return overlaps;
}

const SIZE_RULES: Record<RoomType, { minArea?: number; minSide: number }> = {
  bedroom: { minArea: 70, minSide: 7 },
  bathroom: { minArea: 20, minSide: 4 },
  kitchen: { minArea: 40, minSide: 5 },
  drawing: { minArea: 80, minSide: 8 },
  lounge: { minArea: 80, minSide: 8 },
  carporch: { minArea: 120, minSide: 8.5 },
  corridor: { minSide: 3.5 },
  store: { minSide: 3 },
  other: { minSide: 3 },
  lawn: { minSide: 3 }
};

function checkRoomSizes(rooms: Room[], warnings: string[]): void {
  rooms.forEach((r) => {
    const rule = SIZE_RULES[r.type];
    const area = r.width_ft * r.length_ft;
    const minSide = Math.min(r.width_ft, r.length_ft);
    if (rule.minArea && area < rule.minArea) {
      warnings.push(`"${r.name}" looks small for a ${TYPE_LABELS[r.type].toLowerCase()} (${Math.round(area)} sq ft). Advisory only.`);
    } else if (minSide < rule.minSide) {
      warnings.push(`"${r.name}" looks narrow (${round2(minSide)} ft). Advisory only.`);
    }
  });
}

function checkOpenSpacesAtFront(rooms: Room[], warnings: string[]): void {
  rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type) && r.y_ft > EPS) {
      warnings.push(`"${r.name}" (${TYPE_LABELS[r.type].toLowerCase()}) is not at the front of the plot (starts at y = ${round2(r.y_ft)} ft).`);
    }
  });
}

function pointInRoom(px: number, py: number, r: Room): boolean {
  return px > r.x_ft + EPS && px < r.x_ft + r.width_ft - EPS && py > r.y_ft + EPS && py < r.y_ft + r.length_ft - EPS;
}

function sharesEdge(a: Room, b: Room): boolean {
  const yOverlap = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
  const xOverlap = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
  const touchX = Math.abs(a.x_ft + a.width_ft - b.x_ft) < EPS || Math.abs(b.x_ft + b.width_ft - a.x_ft) < EPS;
  const touchY = Math.abs(a.y_ft + a.length_ft - b.y_ft) < EPS || Math.abs(b.y_ft + b.length_ft - a.y_ft) < EPS;
  return (touchX && yOverlap > 1) || (touchY && xOverlap > 1);
}

// Basic door-access check: where does each door lead, and can every room be reached from the street?
function checkDoorAccess(layout: Layout, warnings: string[]): void {
  const { rooms, plot: { width_ft: W, length_ft: L } } = layout;
  const openings = frontOpenings(layout);
  const adjacency = rooms.map(() => new Set<number>());
  const streetLinked = new Set<number>();

  rooms.forEach((room, i) => {
    const isOpen = OPEN_TYPES.has(room.type);
    // An open front space is reached only if the gate (or a gap in the boundary wall) opens into it.
    if (isOpen && room.y_ft <= EPS && openings.some(([s, e]) => Math.min(e, room.x_ft + room.width_ft) - Math.max(s, room.x_ft) > 1)) streetLinked.add(i);
    const seg = doorSegment(room);
    if (!seg) return;
    const midX = seg.hinge.x + seg.along.x * seg.width / 2;
    const midY = seg.hinge.y + seg.along.y * seg.width / 2;
    const px = midX - seg.inward.x * 0.5; // step 0.5 ft outside the room
    const py = midY - seg.inward.y * 0.5;
    if (px < 0 || px > W || py < 0 || py > L) {
      if (py < 0) { if (!isOpen) streetLinked.add(i); }
      else if (!isOpen) warnings.push(`"${room.name}" door opens onto the plot's ${px < 0 ? 'left' : px > W ? 'right' : 'rear'} boundary wall.`);
      return;
    }
    const target = rooms.findIndex((other, j) => j !== i && pointInRoom(px, py, other));
    if (target === -1) {
      if (!isOpen) warnings.push(`"${room.name}" door opens into unallocated space, not into another room.`);
      return;
    }
    adjacency[i].add(target);
    adjacency[target].add(i);
  });

  // Adjacent open spaces, and joined corridors, have no wall between them.
  rooms.forEach((a, i) => {
    rooms.forEach((b, j) => {
      const bothOpen = OPEN_TYPES.has(a.type) && OPEN_TYPES.has(b.type);
      const bothCorridors = a.type === 'corridor' && b.type === 'corridor';
      if (j > i && (bothOpen || bothCorridors) && sharesEdge(a, b)) {
        adjacency[i].add(j);
        adjacency[j].add(i);
      }
    });
  });

  // Breadth-first search from the street.
  const reached = new Set(streetLinked);
  const queue = [...streetLinked];
  while (queue.length) {
    const cur = queue.shift()!;
    adjacency[cur].forEach((n) => { if (!reached.has(n)) { reached.add(n); queue.push(n); } });
  }
  rooms.forEach((room, i) => {
    if (!reached.has(i)) warnings.push(`"${room.name}" may not be reachable from the street through the drawn doors (simplified check).`);
  });
}

/**
 * validateLayout(rawLayout, requestedPlot)
 * Returns { layout, warnings, errors, renderable, overlaps, flagged, needsRevision }.
 * - Keeps the user's requested plot size.
 * - Trims partially outside rooms (with a warning); rejects invalid rooms (never invents replacements).
 * - Detects overlaps but does NOT move rooms to hide them.
 */
export function validateLayout(input: unknown, requestedPlot: PlotSize): Validation {
  const warnings: string[] = [];
  const errors: string[] = [];
  const fail = (msg: string): Validation => ({ layout: null, warnings, errors: [...errors, msg], renderable: false, overlaps: [], flagged: new Set(), needsRevision: true });

  const raw = asRecord(input);
  if (!raw) return fail('The response is not a JSON object.');
  const rawPlot = asRecord(raw.plot);
  if (!rawPlot) return fail('The response has no "plot" object.');
  if (!Array.isArray(raw.rooms)) return fail('The response has no "rooms" list.');

  const W = Number(requestedPlot.width);
  const L = Number(requestedPlot.length);
  if (!Number.isFinite(W) || !Number.isFinite(L) || W <= 0 || L <= 0) return fail('The requested plot size is invalid.');

  const rw = toNumber(rawPlot.width_ft);
  const rl = toNumber(rawPlot.length_ft);
  if (!Number.isFinite(rw) || !Number.isFinite(rl)) {
    warnings.push(`The returned plot size was not numeric; your requested ${W} × ${L} ft plot was used.`);
  } else if (Math.abs(rw - W) > EPS || Math.abs(rl - L) > EPS) {
    warnings.push(`The AI returned a ${rw} × ${rl} ft plot; your requested ${W} × ${L} ft plot was kept.`);
  }

  let list: unknown[] = raw.rooms;
  if (list.length > MAX_ROOMS) {
    warnings.push(`Only the first ${MAX_ROOMS} of ${list.length} rooms were used (performance limit).`);
    list = list.slice(0, MAX_ROOMS);
  }

  // Round and align room EDGES (not sizes), so neighbours keep sharing exactly one wall.
  const rects = list.map((item) => {
    const r = asRecord(item);
    const [x, y, w, l] = [r?.x_ft, r?.y_ft, r?.width_ft, r?.length_ft].map(toNumber);
    return { x, y, w, l, x0: Math.max(0, x), y0: Math.max(0, y), x1: Math.min(W, x + w), y1: Math.min(L, y + l) };
  });
  const usable = rects.filter((q) => q.x1 - q.x0 >= 1 && q.y1 - q.y0 >= 1);
  const snapX = edgeSnapper(usable.flatMap((q) => [q.x0, q.x1]), W);
  const snapY = edgeSnapper(usable.flatMap((q) => [q.y0, q.y1]), L);

  const rooms: Room[] = [];
  list.forEach((item, i) => {
    const r = asRecord(item);
    if (!r) {
      errors.push(`Room ${i + 1} is not a valid object and was skipped.`);
      return;
    }
    let name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (!name) {
      name = `Room ${i + 1}`;
      warnings.push(`Room ${i + 1} had no name; it is shown as "${name}".`);
    }
    const typeName = typeof r.type === 'string' ? r.type.trim().toLowerCase() : '';
    let type = ROOM_TYPES.find((t) => t === typeName);
    if (!type) {
      warnings.push(`"${name}" had an unknown type ("${String(r.type).slice(0, 20)}"); it is shown as "other".`);
      type = 'other';
    }
    const { x, y, w, l, x0, y0, x1, y1 } = rects[i];
    if (![x, y, w, l].every(Number.isFinite)) {
      errors.push(`"${name}" has missing or non-numeric coordinates and was skipped.`);
      return;
    }
    if ([r.x_ft, r.y_ft, r.width_ft, r.length_ft].some((v) => typeof v === 'string')) {
      warnings.push(`"${name}" had numbers written as text; they were converted.`);
    }
    if (w <= 0 || l <= 0) {
      errors.push(`"${name}" has zero or negative size and was skipped.`);
      return;
    }
    if (x1 - x0 < 1 || y1 - y0 < 1) {
      errors.push(`"${name}" lies outside the plot (or is too thin once trimmed) and was skipped.`);
      return;
    }
    const left = snapX(x0), front = snapY(y0);
    const room: Room = { name, type, x_ft: left, y_ft: front, width_ft: round2(snapX(x1) - left), length_ft: round2(snapY(y1) - front), door: null };
    if (Math.abs(x0 - x) > EPS || Math.abs(y0 - y) > EPS || Math.abs(x1 - (x + w)) > EPS || Math.abs(y1 - (y + l)) > EPS) {
      warnings.push(`"${name}" extended outside the plot and was trimmed to ${room.width_ft} × ${room.length_ft} ft.`);
    }
    room.door = validateDoor(r.door, room, warnings);
    rooms.push(room);
  });

  if (!rooms.length) return fail('No usable rooms were found.');

  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 1500) : '';
  const layout: Layout = { plot: { width_ft: W, length_ft: L }, rooms, notes };

  const overlaps = findRoomOverlaps(rooms);
  const flagged = new Set<number>();
  overlaps.forEach(({ a, b, area }) => {
    flagged.add(a);
    flagged.add(b);
    errors.push(`Overlap: "${rooms[a].name}" and "${rooms[b].name}" overlap by ${area} sq ft.`);
  });

  checkRoomSizes(rooms, warnings);
  checkOpenSpacesAtFront(rooms, warnings);
  checkDoorAccess(layout, warnings);

  return { layout, warnings, errors, renderable: true, overlaps, flagged, needsRevision: errors.length > 0 };
}
