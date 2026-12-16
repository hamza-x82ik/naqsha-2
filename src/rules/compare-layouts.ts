/* Lists every difference between two layouts, so the user can review an AI edit before it
   is applied. The AI always returns the whole house, so nothing it says is assumed to be
   limited to what the user asked for. */

import type { Door, Layout, Room } from '../model/types';
import { TYPE_LABELS } from '../config';
import { round2 } from '../util';

export interface RoomChange { before: Room; after: Room; details: string[] }

export interface LayoutChanges {
  added: Room[];
  removed: Room[];
  changed: RoomChange[];
  unchanged: number;
}

const TOLERANCE_FT = 0.05;
const WALL_NAMES = { N: 'front', S: 'rear', W: 'left', E: 'right' } as const;

const normalName = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
const differs = (a: number, b: number): boolean => Math.abs(a - b) > TOLERANCE_FT;
const sameRect = (a: Room, b: Room): boolean =>
  !differs(a.x_ft, b.x_ft) && !differs(a.y_ft, b.y_ft) && !differs(a.width_ft, b.width_ft) && !differs(a.length_ft, b.length_ft);
const distance = (a: Room, b: Room): number =>
  Math.abs(a.x_ft - b.x_ft) + Math.abs(a.y_ft - b.y_ft) + Math.abs(a.width_ft - b.width_ft) + Math.abs(a.length_ft - b.length_ft) + (a.type === b.type ? 0 : 1000);
const doorText = (door: Door | null): string => (door ? `${WALL_NAMES[door.wall]} wall, ${round2(door.offset_ft)} ft along` : 'none');

export const sizeText = (r: Room): string => `${round2(r.width_ft)} × ${round2(r.length_ft)} ft`;

function describe(before: Room, after: Room): string[] {
  const details: string[] = [];
  if (before.name !== after.name) details.push(`Renamed from “${before.name}”`);
  if (before.type !== after.type) details.push(`Type: ${TYPE_LABELS[before.type]} → ${TYPE_LABELS[after.type]}`);
  if (differs(before.width_ft, after.width_ft) || differs(before.length_ft, after.length_ft)) details.push(`Size: ${sizeText(before)} → ${sizeText(after)}`);
  const dx = after.x_ft - before.x_ft, dy = after.y_ft - before.y_ft;
  const moves: string[] = [];
  if (differs(dx, 0)) moves.push(`${round2(Math.abs(dx))} ft ${dx > 0 ? 'right' : 'left'}`);
  if (differs(dy, 0)) moves.push(`${round2(Math.abs(dy))} ft towards the ${dy > 0 ? 'rear' : 'street'}`);
  if (moves.length) details.push(`Moved: ${moves.join(', ')}`);
  const a = before.door, b = after.door;
  if (a?.wall !== b?.wall || (a && b && differs(a.offset_ft, b.offset_ft))) details.push(`Door: ${doorText(a)} → ${doorText(b)}`);
  return details;
}

export function compareLayouts(before: Layout, after: Layout): LayoutChanges {
  const oldRooms = new Set(before.rooms);
  const newRooms = new Set(after.rooms);
  const pairs: [Room, Room][] = [];
  const pairUp = (isMatch: (a: Room, b: Room) => boolean): void => {
    // Closest pairs first, so rooms that share a name are matched sensibly.
    const options = [...oldRooms].flatMap((a) => [...newRooms].filter((b) => isMatch(a, b)).map((b) => [a, b] as [Room, Room]));
    options.sort((p, q) => distance(...p) - distance(...q));
    options.forEach(([a, b]) => {
      if (!oldRooms.has(a) || !newRooms.has(b)) return;
      oldRooms.delete(a);
      newRooms.delete(b);
      pairs.push([a, b]);
    });
  };
  pairUp((a, b) => normalName(a.name) === normalName(b.name));
  pairUp((a, b) => a.type === b.type && sameRect(a, b)); // the same room under a new name

  const changed = pairs
    .sort((p, q) => after.rooms.indexOf(p[1]) - after.rooms.indexOf(q[1]))
    .map(([a, b]) => ({ before: a, after: b, details: describe(a, b) }))
    .filter((c) => c.details.length > 0);
  return { added: [...newRooms], removed: [...oldRooms], changed, unchanged: pairs.length - changed.length };
}

export const hasChanges = (c: LayoutChanges): boolean => c.added.length + c.removed.length + c.changed.length > 0;
