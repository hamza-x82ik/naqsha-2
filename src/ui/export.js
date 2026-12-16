/* PNG and JSON export, fullscreen. */

import { FURNITURE_NOTE, DISCLAIMER } from '../config';
import { clamp } from '../util';
import { state } from '../state';
import { dom, showMessage } from './dom';
import { drawPlan, drawFloorPlan } from '../render2d/floor-plan';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPlan() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const width = 1400;
  const planW = width - 84;
  const height = Math.round(clamp(78 + 60 + 30 + planW * (L / W) + 112, 700, 2600));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawFloorPlan(canvas.getContext('2d'), width, height, { forExport: true });
  drawPlan(); // restore the on-screen hit-test transform
  canvas.toBlob((blob) => { if (blob) triggerDownload(blob, 'naqsha-concept-plan.png'); }, 'image/png');
}

// Exports { layout, metadata }. "layout" is exactly the shared schema; no keys or personal data.
export function downloadLayoutJson() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const data = {
    layout: state.layout,
    metadata: {
      app: 'Naqsha',
      source: state.source === 'sample' ? 'sample (not AI-generated)' : state.source === 'ai-edit' ? 'AI-edited (Google Gemini)' : 'AI-generated (Google Gemini)',
      model: state.source === 'sample' ? null : state.modelUsed,
      exported_at: new Date().toISOString(),
      needs_revision: state.validation.needsRevision,
      validation_errors: state.validation.errors,
      validation_warnings: state.validation.warnings,
      units: 'feet; origin = front-left plot corner; y increases away from the street',
      disclaimer: `${DISCLAIMER} Measurements are conceptual and require professional verification. ${FURNITURE_NOTE}`
    }
  };
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'naqsha-layout.json');
}

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (dom.workspace.requestFullscreen) dom.workspace.requestFullscreen().catch(() => {});
}
