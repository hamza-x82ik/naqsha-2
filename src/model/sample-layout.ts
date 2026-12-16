/* Built-in sample, hand-made, NOT AI-generated. Rooms tile the 25 x 45 ft plot exactly. */

import type { Layout } from './types';

export const SAMPLE_LAYOUT: Layout = {
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    { "name": "Car Porch", "type": "carporch", "x_ft": 0, "y_ft": 0, "width_ft": 12, "length_ft": 15, "door": { "wall": "N", "offset_ft": 4 } },
    { "name": "Lawn", "type": "lawn", "x_ft": 12, "y_ft": 0, "width_ft": 13, "length_ft": 15, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "TV Lounge", "type": "lounge", "x_ft": 0, "y_ft": 15, "width_ft": 15, "length_ft": 14, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "Kitchen", "type": "kitchen", "x_ft": 15, "y_ft": 15, "width_ft": 10, "length_ft": 9, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Bathroom 2", "type": "bathroom", "x_ft": 15, "y_ft": 24, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } },
    { "name": "Corridor", "type": "corridor", "x_ft": 10, "y_ft": 29, "width_ft": 5, "length_ft": 16, "door": { "wall": "N", "offset_ft": 1 } },
    { "name": "Bedroom 1", "type": "bedroom", "x_ft": 0, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "E", "offset_ft": 3 } },
    { "name": "Bathroom 1", "type": "bathroom", "x_ft": 0, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "E", "offset_ft": 1 } },
    { "name": "Bedroom 2", "type": "bedroom", "x_ft": 15, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Store", "type": "store", "x_ft": 15, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } }
  ],
  "notes": "Hand-made sample for a typical 25 x 45 ft (5 marla) plot: car porch and lawn at the front, lounge in the middle, two bedrooms with bathrooms at the back off a central corridor. Yeh sirf misaali naqsha hai, AI se nahi bana."
};
