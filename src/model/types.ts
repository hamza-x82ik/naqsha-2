/* Shared data types.

   GEOMETRY CONVENTIONS (used everywhere):
   - All measurements are in feet. Plot origin (0,0) is the FRONT-LEFT corner.
   - x grows to the right. y = 0 is the street side and y grows towards the back.
   - Door walls: N = front wall (min y), S = rear wall (max y), W = left (min x),
     E = right (max x). These are drawing directions, NOT compass directions.
   - A door offset is where the opening STARTS, measured from the left end of N/S
     walls or the front end of E/W walls.
   - 2D canvas: the street is at the bottom, so canvasY = top + (length - y) * scale.
   - Three.js: 1 unit = 1 foot and worldZ = -y, so the model is not mirrored. */

export const ROOM_TYPES = ['bedroom', 'bathroom', 'kitchen', 'drawing', 'lounge', 'carporch', 'lawn', 'corridor', 'store', 'other'] as const;

export type RoomType = (typeof ROOM_TYPES)[number];
export type Wall = 'N' | 'S' | 'E' | 'W';
/** 'h' lines have a constant y; 'v' lines have a constant x. */
export type Orientation = 'h' | 'v';

export interface Door { wall: Wall; offset_ft: number }

export interface Room {
  name: string;
  type: RoomType;
  x_ft: number;
  y_ft: number;
  width_ft: number;
  length_ft: number;
  door: Door | null;
}

export interface Plot { width_ft: number; length_ft: number }

export interface Layout { plot: Plot; rooms: Room[]; notes: string }

/** The plot size the user asked for. */
export interface PlotSize { width: number; length: number }

export interface Overlap { a: number; b: number; area: number }

interface ValidationMessages {
  warnings: string[];
  errors: string[];
  overlaps: Overlap[];
  /** Indexes of rooms that overlap another room. */
  flagged: Set<number>;
  needsRevision: boolean;
}

export type Validation =
  | (ValidationMessages & { renderable: true; layout: Layout })
  | (ValidationMessages & { renderable: false; layout: null });

export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface Point { x: number; y: number }

export interface DoorSegment {
  wall: Wall;
  orientation: Orientation;
  line: number;
  start: number;
  end: number;
  width: number;
  hinge: Point;
  along: Point;
  inward: Point;
}

export interface WallSegment {
  orientation: Orientation;
  line: number;
  start: number;
  end: number;
  capStart?: boolean;
  capEnd?: boolean;
}

export interface FurnitureItem {
  kind: string;
  /** Index into layout.rooms. */
  room: number;
  /** The wall the item's back faces. */
  side: Wall;
  cx: number;
  cy: number;
  w: number;
  d: number;
  rect: Rect;
  along?: number;
  variant?: string;
  seats?: number;
}

export type LayoutSource = 'sample' | 'ai' | 'ai-edit';
