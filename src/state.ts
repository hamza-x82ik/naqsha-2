/* Application state: one object, one source of truth for the current design. */

import type { FurnitureItem, Layout, LayoutSource, Validation } from './model/types';

type RenderableValidation = Extract<Validation, { renderable: true }>;

export interface AppState {
  apiKey: string;
  workingModel: string;
  preferredModel: string;
  layout: Layout | null;
  validation: RenderableValidation | null;
  source: LayoutSource | null;
  modelUsed: string;
  previous: { validation: RenderableValidation; source: LayoutSource; model: string } | null;
  busy: boolean;
  busyKind: '' | 'generate' | 'edit';
  requestId: number;
  abortController: AbortController | null;
  genTimer: ReturnType<typeof setInterval> | null;
  genStart: number;
  genLabel: string;
  activeTab: '2d' | '3d';
  layoutVersion: number;
  selectedRoom: number;
  furniture: FurnitureItem[];
  furnitureVersion: number;
  view: {
    furniture: boolean;
    labels: boolean;
    wallMode: 'full' | 'low' | 'floor';
    theme: 'modern' | 'minimal' | 'premium';
    quality: 'performance' | 'standard' | 'high';
    colorCoded: boolean;
    autoRotate: boolean;
  };
}

export const state: AppState = {
  apiKey: '',            // kept in memory; optionally persisted to localStorage
  workingModel: '',      // last Gemini model that answered successfully
  layout: null,          // the single validated layout (source of truth)
  validation: null,      // result of validateLayout() for the current layout
  source: null,          // 'sample' | 'ai' | 'ai-edit'
  modelUsed: '',
  previous: null,        // one-level undo snapshot for AI edits
  busy: false,           // prevents concurrent Gemini requests
  busyKind: '',          // 'generate' | 'edit'
  requestId: 0,          // increments per request; stale responses are ignored
  abortController: null, // lets the user cancel the running request
  genTimer: null,        // setInterval id for the elapsed-time display
  genStart: 0,
  genLabel: '',
  preferredModel: '',    // optional model chosen in Settings (falls back if unavailable)
  activeTab: '2d',
  layoutVersion: 0,      // increments whenever the layout changes (3D rebuild check)
  selectedRoom: -1,      // index into layout.rooms, or -1
  furniture: [],         // illustrative furniture placements (shared by 2D and 3D)
  furnitureVersion: -1,
  view: {                // display-only settings: they never change the layout
    furniture: true,
    labels: true,
    wallMode: 'low',     // 'full' | 'low' | 'floor' — default: furnished dollhouse
    theme: 'modern',
    quality: 'standard',
    colorCoded: false,
    autoRotate: false
  }
};
