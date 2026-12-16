/* Prompts and response schema. Gemini only produces rooms; furniture is generated locally. */

import type { Layout, Plot, PlotSize } from '../model/types';
import { ROOM_TYPES } from '../model/types';
import type { JsonSchema } from './provider';

export const SYSTEM_PROMPT = `You are a residential concept-layout generator for affordable single-storey Pakistani homes. Convert the user's description (English, Urdu or Roman Urdu) into a simple rectangular room layout in feet. Return only JSON matching the supplied schema.

COORDINATES (feet): origin (0,0) = FRONT-LEFT plot corner. x grows to the right (0..plot.width_ft). y grows from the FRONT street boundary (y = 0) towards the back (0..plot.length_ft). A room covers x_ft..x_ft+width_ft and y_ft..y_ft+length_ft.
DOORS: wall "N" = front wall (room's min y), "S" = rear wall (max y), "W" = left wall (min x), "E" = right wall (max x). door.offset_ft is where a 3 ft opening STARTS, measured from the left end of N/S walls or the front end of E/W walls; offset_ft + 3 must not exceed that wall's length.

RULES:
- The plot dimensions are fixed and must exactly match the user request. Single storey only.
- All rooms have positive size, lie inside the plot and must not overlap (touching edges is fine). Use whole or half-foot values and practical proportions.
- Prioritize requested bedrooms, bathrooms, kitchen, lounge and circulation for the available area. If everything cannot fit reasonably, keep the core rooms and explain the compromise in notes; do not force unrealistic rooms.
- Car porch and lawn are open spaces placed at the front (y_ft = 0) where possible.
- Corridors are circulation, at least 3.5 ft wide. Every door must open onto a neighbouring corridor, lounge, open space or the street — never into a side/rear boundary, empty unallocated space or a solid wall. Prefer aligned shared-wall openings.
- Allowed types: bedroom, bathroom, kitchen, drawing, lounge, carporch, lawn, corridor, store, other.
- Do not claim compliance with building regulations, structural, ventilation or accessibility standards.
- notes: 2-4 short sentences in English and Roman Urdu stating compromises or missing rooms.

EXAMPLE (format and geometry only), plot 20 x 30:
{"plot":{"width_ft":20,"length_ft":30},"rooms":[
{"name":"Car Porch","type":"carporch","x_ft":0,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lawn","type":"lawn","x_ft":10,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lounge","type":"lounge","x_ft":0,"y_ft":12,"width_ft":20,"length_ft":8,"door":{"wall":"N","offset_ft":4}},
{"name":"Bedroom","type":"bedroom","x_ft":0,"y_ft":20,"width_ft":12,"length_ft":10,"door":{"wall":"N","offset_ft":4}},
{"name":"Bathroom","type":"bathroom","x_ft":12,"y_ft":20,"width_ft":8,"length_ft":10,"door":{"wall":"N","offset_ft":2}}],
"notes":"Compact illustrative layout without a kitchen. Chota misaali naqsha hai; kitchen shamil nahi."}`;

// Mirrors the shared layout format exactly. Each provider adapter converts it if needed.
export const LAYOUT_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    plot: {
      type: 'object',
      properties: { width_ft: { type: 'number' }, length_ft: { type: 'number' } },
      required: ['width_ft', 'length_ft']
    },
    rooms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          type: { type: 'string', enum: ROOM_TYPES },
          x_ft: { type: 'number' },
          y_ft: { type: 'number' },
          width_ft: { type: 'number' },
          length_ft: { type: 'number' },
          door: {
            type: 'object',
            properties: {
              wall: { type: 'string', enum: ['N', 'S', 'E', 'W'] },
              offset_ft: { type: 'number' }
            },
            required: ['wall', 'offset_ft']
          }
        },
        required: ['name', 'type', 'x_ft', 'y_ft', 'width_ft', 'length_ft', 'door']
      }
    },
    notes: { type: 'string' }
  },
  required: ['plot', 'rooms', 'notes']
};

export function buildGeneratePrompt(plot: PlotSize, requirements: string): string {
  return `Plot (fixed — do not change): width_ft = ${plot.width}, length_ft = ${plot.length}. The street / front is at y = 0.

User requirements:
"""
${requirements}
"""

Return the complete layout JSON for this plot.`;
}

export function buildEditPrompt(plot: Plot, layout: Layout, request: string): string {
  return `CURRENT layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft}:
${JSON.stringify(layout)}

Requested change (English, Urdu or Roman Urdu):
"""
${request}
"""

Return the COMPLETE updated layout JSON (all rooms). Keep the plot size. Keep unaffected rooms in place where possible. No overlaps; all rooms inside the plot. Explain compromises in notes.`;
}

export function buildRepairPrompt(plot: Plot, layout: Layout, issues: string[]): string {
  return `This layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft} has geometry problems:
${JSON.stringify(layout)}

Problems found by the validator:
${issues.map((i) => `- ${i}`).join('\n')}

Fix them and return the COMPLETE corrected layout JSON. Rooms must not overlap (touching is fine) and must stay inside the plot. Keep the same rooms where possible.`;
}
