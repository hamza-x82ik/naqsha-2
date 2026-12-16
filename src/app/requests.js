/* AI request lifecycle: busy state, elapsed timer, cancellation and errors. */

import { state } from '../state';
import { hideSecret } from '../ai/provider';
import { dom, showMessage } from '../ui/dom';
import { setStatus } from '../ui/status';

// ---------- Generation timer, busy state and cancellation ----------

function setBusy(busy) {
  state.busy = busy;
  dom.generateBtn.disabled = busy;
  dom.sampleBtn.disabled = busy;
  dom.editBtn.disabled = busy;
  dom.undoBtn.disabled = busy || !state.previous;
}

function updateTimerText() {
  const seconds = Math.floor((performance.now() - state.genStart) / 1000);
  dom.genTimer.textContent = `${state.genLabel} ${seconds}s`;
}

export function setGenerationLabel(label) {
  state.genLabel = label;
  updateTimerText();
}

function stopGenerationTimer() {
  clearInterval(state.genTimer);
  state.genTimer = null;
  dom.genProgress.hidden = true;
}

// Starts a cancellable request. Returns { id, signal } or null if one is already running.
export function beginRequest(label, kind) {
  if (state.busy) return null;
  const id = ++state.requestId;
  state.abortController = new AbortController();
  state.busyKind = kind;
  setBusy(true);
  setStatus('generating');
  state.genStart = performance.now();
  state.genLabel = label;
  dom.genProgress.hidden = false;
  updateTimerText();
  clearInterval(state.genTimer);
  state.genTimer = setInterval(updateTimerText, 1000); // genuine elapsed time, no fake percentages
  dom.diagBox.hidden = true;
  return { id, signal: state.abortController.signal };
}

// True only while this request is still the latest one (not cancelled or replaced).
export function isCurrent(id) {
  return id === state.requestId && state.busy;
}

export function endRequest(id) {
  if (id !== state.requestId) return; // a newer request (or a cancel) already cleaned up
  stopGenerationTimer();
  state.abortController = null;
  setBusy(false);
}

export function cancelGeneration() {
  if (!state.busy) return;
  if (state.abortController) state.abortController.abort();
  state.requestId += 1; // any late response from the cancelled request is now ignored
  stopGenerationTimer();
  state.abortController = null;
  setBusy(false);
  setStatus('cancelled');
  const el = state.busyKind === 'edit' ? dom.editMessage : dom.formMessage;
  showMessage(el, 'Generation cancelled. Your previous design has been preserved.', 'info');
}

export function showError(el, err) {
  // The technical details sit in the Generate card, so an edit error must point there.
  const where = el === dom.editMessage ? ' See “Technical details” in the Generate card.' : '';
  showMessage(el, hideSecret(err.message, state.apiKey) + where, 'error');
  if (err.diag || err.kind) {
    dom.diagText.textContent = hideSecret(`Time: ${new Date().toISOString()}\nAction: ${state.busyKind}\nType: ${err.kind || 'error'}\n${err.diag || err.message}`, state.apiKey);
    dom.diagBox.hidden = false;
  }
}
