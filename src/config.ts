/* Shared constants. All measurements are in feet. */

import type { RoomType } from './model/types';

export const MIN_PLOT_FT = 10;
export const MAX_PLOT_FT = 150;
export const MAX_REQUIREMENT_CHARS = 1000;
export const MAX_EDIT_CHARS = 300;
export const MAX_ROOMS = 40;
export const EPS = 0.01; // floating-point tolerance (feet) for overlap / touching checks

export const WALL_HEIGHT = 10;
export const WALL_THICKNESS = 0.75;
export const DOOR_HEIGHT = 7;
export const NOMINAL_DOOR_WIDTH = 3;
export const BOUNDARY_WALL_HEIGHT = 3;
export const BOUNDARY_WALL_THICKNESS = 0.5;

export const LOW_WALL_HEIGHT = 3.5; // dollhouse viewing height (display only; design height stays 10 ft)

export const EYE_HEIGHT = 5.5;
export const WALK_SPEED = 7;       // feet per second (comfortable walking pace indoors)
export const PLAYER_RADIUS = 0.7;  // feet, used for wall and furniture collision
export const ORBIT_FOV = 45;       // camera field of view for the 3D overview
export const WALK_FOV = 70;        // wider view feels natural indoors
export const POINTER_SPEED = 0.7;  // mouse-look sensitivity in the walkthrough

export const FURNITURE_NOTE = 'Furniture and finishes are illustrative and can differ from actual construction.';

export const OPEN_TYPES: ReadonlySet<RoomType> = new Set<RoomType>(['lawn', 'carporch']); // open-air spaces: no full-height walls

export const ROOM_COLORS: Record<RoomType, string> = {
  bedroom: '#9fbad8',
  bathroom: '#c5b8e0',
  kitchen: '#f1d78c',
  drawing: '#f2c183',
  lounge: '#dca48e',
  carporch: '#d5d5d1',
  lawn: '#a8c899',
  corridor: '#e8dec7',
  store: '#bfa48c',
  other: '#d9d3c5'
};

export const TYPE_LABELS: Record<RoomType, string> = {
  bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', drawing: 'Drawing room',
  lounge: 'Lounge', carporch: 'Car porch', lawn: 'Lawn', corridor: 'Corridor', store: 'Store', other: 'Other'
};

export const DISCLAIMER = 'AI concept only — not an architect-approved or structural design.';
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';

export const EXAMPLES: Record<string, string> = {
  small: 'We are a small family. I want two bedrooms, two bathrooms, a kitchen, a TV lounge, a car porch and a small lawn at the front.',
  privacy: 'Mujhe privacy chahiye: drawing room samnay ho taake mehman ghar ke andar na aayein. 3 bedrooms, 2 bathrooms, kitchen, family lounge aur car porch.',
  budget: 'Budget kam hai. Simple ghar chahiye: 2 bedrooms, 1 bathroom, chota kitchen, TV lounge aur car porch. Lawn zaroori nahi.',
  urdu: 'مجھے دو بیڈ روم، دو باتھ روم، ایک کچن، ڈرائنگ روم، ٹی وی لاؤنج اور گاڑی کے لیے پورچ چاہیے۔'
};
