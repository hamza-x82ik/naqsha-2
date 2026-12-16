/* Applying a validated layout to the whole app, loading the sample, and undo. */

import { state } from '../state';
import { SAMPLE_LAYOUT } from '../model/sample-layout';
import { validateLayout } from '../rules/validate-layout';
import { computeFurnitureLayout, furnitureNotices } from '../furniture/placement';
import { dom, showMessage } from '../ui/dom';
import { setStatus } from '../ui/status';
import { setPlotInputs } from '../ui/plot-form';
import { renderStats, renderRoomSchedule, renderValidation, renderSourceInfo, renderFurnitureNotice, updateCost } from '../ui/results';
import { drawPlan } from '../render2d/floor-plan';
import { three } from '../render3d/runtime';
import { buildHouseModel } from '../render3d/house';
import { hideRoomInfo } from '../render3d/view';
import { endTour } from '../render3d/tour';

// Applies a validated layout to the whole app: one source of truth for every view.
export function applyLayout(validation, source, model = '') {
  if (three.tour) endTour();
  state.selectedRoom = -1;
  hideRoomInfo();
  state.layout = validation.layout;
  state.validation = validation;
  state.source = source;
  state.modelUsed = model;
  state.layoutVersion += 1;
  drawPlan();
  renderStats();
  renderRoomSchedule();
  renderValidation();
  renderSourceInfo();
  renderFurnitureNotice(furnitureNotices(state.layout, validation.flagged, getFurniture()));
  updateCost();
  dom.undoBtn.disabled = state.busy || !state.previous;
  if (three.ready && state.activeTab === '3d') buildHouseModel();
}

export function loadSample(fromButton = true) {
  if (state.busy) return;
  const sample = JSON.parse(JSON.stringify(SAMPLE_LAYOUT));
  const result = validateLayout(sample, { width: sample.plot.width_ft, length: sample.plot.length_ft });
  setPlotInputs(sample.plot.width_ft, sample.plot.length_ft);
  state.previous = null;
  applyLayout(result, 'sample');
  if (fromButton) {
    setStatus('sample');
    showMessage(dom.formMessage, 'Sample layout loaded — not AI-generated. No request was sent to Gemini.', 'info');
  }
}

// Cached per layout so 2D and 3D use the identical list.
export function getFurniture() {
  if (!state.layout) return [];
  if (state.furnitureVersion !== state.layoutVersion) {
    state.furniture = computeFurnitureLayout(state.layout, state.validation.flagged);
    state.furnitureVersion = state.layoutVersion;
  }
  return state.furniture;
}

export function undoEdit() {
  if (!state.previous || state.busy) return;
  const prev = state.previous;
  state.previous = null;
  applyLayout(prev.validation, prev.source, prev.model);
  setPlotInputs(prev.validation.layout.plot.width_ft, prev.validation.layout.plot.length_ft);
  showMessage(dom.editMessage, 'Previous layout restored.', 'info');
}
