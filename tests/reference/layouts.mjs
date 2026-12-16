// Eleven fixed input layouts: the built-in sample plus ten varied homes.
// They avoid the geometry bugs fixed in Phase 1, so the original app and the
// refactored app must produce identical results for every one of them.

const room = (name, type, x, y, w, l, wall, offset) => ({
  name, type, x_ft: x, y_ft: y, width_ft: w, length_ft: l,
  door: wall ? { wall, offset_ft: offset } : null
});

// Porch and second front space, then lounge with service rooms, then bedrooms around a corridor.
function home(W, L, { front = 'lawn', frontL, midL, porchW, loungeW, corridorX, corridorW = 4, bathL = 6, notes = '' }) {
  const y1 = frontL, y2 = frontL + midL, back = L - y2;
  const right = corridorX + corridorW;
  return {
    plot: { width_ft: W, length_ft: L },
    rooms: [
      room('Car Porch', 'carporch', 0, 0, porchW, frontL, 'N', 2),
      front === 'lawn'
        ? room('Lawn', 'lawn', porchW, 0, W - porchW, frontL, 'N', 2)
        : room('Drawing Room', front, porchW, 0, W - porchW, frontL, 'W', frontL - 5),
      room('Family Lounge', 'lounge', 0, y1, loungeW, midL, 'N', 3),
      room('Kitchen', 'kitchen', loungeW, y1, W - loungeW, midL - bathL, 'W', 2),
      room('Guest Bath', 'bathroom', loungeW, y2 - bathL, W - loungeW, bathL, 'W', 1),
      room('Corridor', 'corridor', corridorX, y2, corridorW, back, 'N', 0.5),
      room('Bedroom 1', 'bedroom', 0, y2, corridorX, back - bathL, 'E', 3),
      room('Bath 1', 'bathroom', 0, L - bathL, corridorX, bathL, 'E', 1),
      room('Bedroom 2', 'bedroom', right, y2, W - right, back - bathL, 'W', 3),
      room('Store', 'store', right, L - bathL, W - right, bathL, 'W', 1)
    ],
    notes
  };
}

const overlapping = home(30, 50, { frontL: 15, midL: 16, porchW: 14, loungeW: 18, corridorX: 12 });
overlapping.rooms[3].x_ft -= 4; // kitchen pushed into the lounge

const trimmed = home(30, 55, { frontL: 16, midL: 17, porchW: 14, loungeW: 18, corridorX: 12 });
trimmed.rooms[8].width_ft += 6;                  // sticks out of the plot
trimmed.rooms[4].type = 'spa';                   // unknown type
trimmed.rooms[6].door = { wall: 'E', offset_ft: 90 }; // door off the end of its wall
trimmed.rooms[9].door = null;                    // no door information

export const VARIED_LAYOUTS = {
  'five-marla': home(25, 45, { frontL: 15, midL: 14, porchW: 13, loungeW: 15, corridorX: 10, bathL: 5 }),
  'ten-marla-drawing-room': home(35, 65, { front: 'drawing', frontL: 18, midL: 20, porchW: 17, loungeW: 20, corridorX: 15, corridorW: 5 }),
  'one-kanal': home(50, 90, { frontL: 24, midL: 28, porchW: 22, loungeW: 30, corridorX: 22, corridorW: 6, bathL: 9 }),
  'narrow-plot': home(20, 45, { frontL: 14, midL: 14, porchW: 11, loungeW: 12, corridorX: 8, bathL: 5 }),
  'square-plot': home(40, 45, { frontL: 14, midL: 15, porchW: 16, loungeW: 24, corridorX: 18 }),
  'half-foot-sizes': home(27.5, 48.5, { frontL: 15.5, midL: 15.5, porchW: 12.5, loungeW: 16.5, corridorX: 11.5, bathL: 5.5 }),
  'large-plot': home(100, 120, { frontL: 30, midL: 40, porchW: 30, loungeW: 60, corridorX: 45, corridorW: 8, bathL: 14 }),
  'plain-names': home(32, 52, { frontL: 15, midL: 17, porchW: 15, loungeW: 19, corridorX: 14, notes: 'چھوٹا گھر' }),
  'overlapping-rooms': overlapping,
  'trimmed-and-corrected': trimmed
};
