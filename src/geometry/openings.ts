/* Door openings and the front gate, in plot coordinates. */

import type { DoorSegment, Layout, Point, Room, Wall } from '../model/types';
import { EPS, NOMINAL_DOOR_WIDTH, OPEN_TYPES } from '../config';
import { clamp } from '../util';
import { mergeIntervals } from './intervals';
import type { Interval } from './intervals';

export function wallLength(room: Room, wall: Wall): number {
  return (wall === 'N' || wall === 'S') ? room.width_ft : room.length_ft;
}

// Nominal 3 ft door; smaller opening on narrow walls.
export function doorWidthFor(wallLen: number): number {
  return Math.min(NOMINAL_DOOR_WIDTH, Math.max(wallLen - 1, wallLen * 0.6));
}

// Returns the door opening geometry in plot coordinates, or null.
export function doorSegment(room: Room): DoorSegment | null {
  if (!room.door) return null;
  const { wall, offset_ft: off } = room.door;
  const width = doorWidthFor(wallLength(room, wall));
  const x0 = room.x_ft, y0 = room.y_ft, x1 = room.x_ft + room.width_ft, y1 = room.y_ft + room.length_ft;
  if (wall === 'N') return { wall, orientation: 'h', line: y0, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y0 }, along: { x: 1, y: 0 }, inward: { x: 0, y: 1 } };
  if (wall === 'S') return { wall, orientation: 'h', line: y1, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y1 }, along: { x: 1, y: 0 }, inward: { x: 0, y: -1 } };
  if (wall === 'W') return { wall, orientation: 'v', line: x0, start: y0 + off, end: y0 + off + width, width, hinge: { x: x0, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: 1, y: 0 } };
  return { wall, orientation: 'v', line: x1, start: y0 + off, end: y0 + off + width, width, hinge: { x: x1, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: -1, y: 0 } };
}

/** Doors of enclosed rooms that open straight onto the street. */
function streetDoors(layout: Layout): Interval[] {
  return layout.rooms.flatMap((r): Interval[] => {
    const seg = OPEN_TYPES.has(r.type) ? null : doorSegment(r);
    return seg && seg.wall === 'N' && seg.line <= EPS ? [[seg.start, seg.end]] : [];
  });
}

/**
 * Front gate position (shared by 2D and 3D so they always agree). In order: the car
 * porch; the plot centre if a lawn is there; a street-facing door; any lawn; the centre.
 */
export function gateRange(layout: Layout): { start: number; end: number } {
  const W = layout.plot.width_ft;
  const clamped = (start: number, end: number): { start: number; end: number } =>
    ({ start: clamp(start, 0.5, W - 1.5), end: clamp(end, 1.5, W - 0.5) });
  const open = layout.rooms.filter((r) => OPEN_TYPES.has(r.type) && r.y_ft <= EPS);
  const porch = open.find((r) => r.type === 'carporch' && r.width_ft >= 6);
  if (porch) return clamped(porch.x_ft + 1, porch.x_ft + porch.width_ft - 1);

  const centre = clamped(W / 2 - 2, W / 2 + 2);
  if (open.some((r) => r.x_ft <= centre.start + EPS && r.x_ft + r.width_ft >= centre.end - EPS)) return centre;
  const door = streetDoors(layout)[0];
  if (door) return clamped((door[0] + door[1]) / 2 - 2, (door[0] + door[1]) / 2 + 2);
  const widest = open.sort((a, b) => b.width_ft - a.width_ft)[0];
  if (widest) {
    const middle = widest.x_ft + widest.width_ft / 2, half = Math.min(2, widest.width_ft / 2);
    return clamped(middle - half, middle + half);
  }
  return centre;
}

/**
 * Middle of the main entrance: the house door nearest the street, then nearest the gate, that
 * opens onto a porch, a lawn or the street. Doors between two rooms do not count.
 */
export function mainEntrance(layout: Layout): Point | null {
  const gate = gateRange(layout);
  const fromGate = (p: Point): number => Math.abs(p.x - (gate.start + gate.end) / 2);
  const doors = layout.rooms.flatMap((r): Point[] => {
    const seg = OPEN_TYPES.has(r.type) ? null : doorSegment(r);
    if (!seg) return [];
    const middle = { x: seg.hinge.x + seg.along.x * seg.width / 2, y: seg.hinge.y + seg.along.y * seg.width / 2 };
    const x = middle.x - seg.inward.x / 2, y = middle.y - seg.inward.y / 2; // half a foot outside the door
    const outside = y < 0 || layout.rooms.some((o) => OPEN_TYPES.has(o.type) && x > o.x_ft && x < o.x_ft + o.width_ft && y > o.y_ft && y < o.y_ft + o.length_ft);
    return outside ? [middle] : [];
  });
  return doors.sort((a, b) => (Math.abs(a.y - b.y) > EPS ? a.y - b.y : fromGate(a) - fromGate(b)))[0] ?? null;
}

/** All gaps in the front boundary wall, left to right: the gate and every street-facing door. */
export function frontOpenings(layout: Layout): Interval[] {
  const gate = gateRange(layout);
  return mergeIntervals([[gate.start, gate.end], ...streetDoors(layout)]);
}
