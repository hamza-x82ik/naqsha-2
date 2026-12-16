/* Plot presets and form handling. */

import { MIN_PLOT_FT, MAX_PLOT_FT } from '../config';
import { fmtArea } from '../util';
import { all, dom, clearMessage } from './dom';
import { updateCost } from './results';

// Reads and validates the plot inputs. Never silently changes the user's values.
/** @returns {{ ok: false, message: string } | { ok: true, width: number, length: number }} */
export function readPlotInputs() {
  const rawW = dom.plotWidth.value.trim();
  const rawL = dom.plotLength.value.trim();
  if (rawW === '' || rawL === '') return { ok: false, message: 'Please enter both plot width and length in feet.' };
  const width = Number(rawW);
  const length = Number(rawL);
  if (!Number.isFinite(width) || !Number.isFinite(length)) return { ok: false, message: 'Plot dimensions must be numbers.' };
  if (width <= 0 || length <= 0) return { ok: false, message: 'Plot dimensions must be positive.' };
  if (width < MIN_PLOT_FT || width > MAX_PLOT_FT || length < MIN_PLOT_FT || length > MAX_PLOT_FT) {
    return { ok: false, message: `This prototype supports ${MIN_PLOT_FT}–${MAX_PLOT_FT} ft for each dimension.` };
  }
  return { ok: true, width, length };
}

export function updatePlotArea() {
  const plot = readPlotInputs();
  dom.plotArea.textContent = plot.ok ? fmtArea(plot.width * plot.length) : '—';
  dom.plotError.textContent = plot.ok === false ? plot.message : '';
  all('.preset').forEach((btn) => {
    const match = plot.ok && Number(btn.dataset.width) === plot.width && Number(btn.dataset.length) === plot.length;
    btn.classList.toggle('active', match);
    btn.setAttribute('aria-pressed', String(match));
  });
}

export function setPlotInputs(width, length) {
  dom.plotWidth.value = width;
  dom.plotLength.value = length;
  updatePlotArea();
}

export function updateCharCount() {
  dom.charCount.textContent = String(dom.requirements.value.length);
}

export function resetInputs() {
  setPlotInputs(25, 45);
  dom.requirements.value = '';
  updateCharCount();
  dom.editInput.value = '';
  dom.rateInput.value = '';
  clearMessage(dom.formMessage);
  clearMessage(dom.editMessage);
  dom.diagBox.hidden = true;
  updateCost();
}
