/* "Edit with AI" flow: request → validate → user reviews every change → apply. */

import { MAX_EDIT_CHARS } from '../config';
import { state } from '../state';
import { compareLayouts, hasChanges } from '../rules/compare-layouts';
import { validateLayout } from '../rules/validate-layout';
import { buildEditPrompt } from '../ai/prompts';
import { AiError } from '../ai/provider';
import { dom, showMessage, clearMessage } from '../ui/dom';
import { reviewEdit } from '../ui/edit-review';
import { setStatus } from '../ui/status';
import { applyLayout } from './design';
import { requestLayout, repairOverlaps } from './layout-requests';
import { setGenerationLabel, beginRequest, isCurrent, endRequest, showError } from './requests';

export async function editLayout(event) {
  event.preventDefault();
  if (state.busy) return;
  clearMessage(dom.editMessage);
  const request = dom.editInput.value.trim();
  if (!state.layout) { showMessage(dom.editMessage, 'Load the sample or generate a layout first.', 'error'); return; }
  if (!request) { showMessage(dom.editMessage, 'Type the change you want, e.g. “Make the kitchen bigger”.', 'error'); return; }
  if (request.length > MAX_EDIT_CHARS) { showMessage(dom.editMessage, `Please keep edits under ${MAX_EDIT_CHARS} characters.`, 'error'); return; }
  if (!state.apiKey) {
    setStatus('keyRequired');
    showMessage(dom.editMessage, 'AI editing needs a Gemini API key. Add one in Settings.', 'error');
    return;
  }

  const snapshot = { validation: state.validation, source: state.source, model: state.modelUsed };
  const plot = state.layout.plot; // the original fixed plot
  const req = beginRequest('Preparing your change…', 'edit');
  if (!req) return;
  let proposal = null;
  showMessage(dom.editMessage, 'Sending the current layout and your change to Google Gemini…', 'info');
  try {
    const { data, model } = await requestLayout(buildEditPrompt(plot, state.layout, request), req.signal);
    if (!isCurrent(req.id)) return;
    let result = validateLayout(data, { width: plot.width_ft, length: plot.length_ft });
    if (!result.renderable) {
      throw new AiError('geometry', 'The edited layout could not be used because of geometry problems. The previous layout has been kept.', { diag: result.errors.join('\n') });
    }
    let usedModel = model;
    let note = '';
    if (result.overlaps.length) {
      setGenerationLabel('Rooms overlap — sending one extra repair request…');
      showMessage(dom.editMessage, 'The edit made rooms overlap. Naqsha is making ONE extra request asking Gemini to repair them.', 'info');
      const repair = await repairOverlaps(result, model, req.signal);
      if (!isCurrent(req.id)) return;
      ({ result, model: usedModel, note } = repair);
    }
    proposal = { result, model: usedModel, note };
  } catch (err) {
    if (!isCurrent(req.id)) return;
    setStatus('error');
    showError(dom.editMessage, err);
  } finally {
    endRequest(req.id);
  }
  if (proposal) await reviewAndApply(proposal, snapshot);
}

async function reviewAndApply({ result, model, note }, snapshot) {
  const currentStatus = state.source === 'sample' ? 'sample' : 'generated';
  const changes = compareLayouts(snapshot.validation.layout, result.layout);
  if (!hasChanges(changes)) {
    setStatus(currentStatus);
    showMessage(dom.editMessage, 'The AI did not change any room. Your design is the same. Try describing the change in another way.', 'info');
    return;
  }
  setStatus('review');
  showMessage(dom.editMessage, 'Review the proposed changes. Nothing has been changed yet.', 'info');
  const accepted = await reviewEdit(changes, result.errors, note);
  if (!accepted) {
    setStatus(currentStatus);
    showMessage(dom.editMessage, 'Changes not applied. Your design is the same as before.', 'info');
    return;
  }
  state.previous = snapshot;
  applyLayout(result, 'ai-edit', model);
  setStatus('generated');
  dom.editInput.value = '';
  showMessage(dom.editMessage, result.errors.length
    ? `Changes applied, but the new layout has ${result.errors.length} issue(s) — see Validation. You can Undo.`
    : 'Changes applied. You can Undo if you prefer the previous layout.', result.errors.length ? 'error' : 'ok');
}
