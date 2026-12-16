/* Asking the AI for a layout. Replies are untrusted and must go through validateLayout(). */

import { ai } from '../ai';
import { SYSTEM_PROMPT, LAYOUT_SCHEMA, buildRepairPrompt } from '../ai/prompts';
import { validateLayout } from '../rules/validate-layout';
import { setGenerationLabel } from './requests';

/** Resolves to { data, model }. */
export function requestLayout(prompt, signal) {
  return ai.requestJson({ system: SYSTEM_PROMPT, prompt, schema: LAYOUT_SCHEMA, signal, onProgress: setGenerationLabel });
}

/**
 * ONE disclosed repair request for a layout with overlapping rooms. The repaired layout is
 * used only if it has fewer overlaps. Returns { result, model, note }.
 */
export async function repairOverlaps(result, model, signal) {
  const { plot } = result.layout;
  try {
    const reply = await requestLayout(buildRepairPrompt(plot, result.layout, result.errors), signal);
    const repaired = validateLayout(reply.data, { width: plot.width_ft, length: plot.length_ft });
    if (repaired.renderable && repaired.overlaps.length < result.overlaps.length) {
      return {
        result: repaired, model: reply.model,
        note: repaired.overlaps.length ? ' The repair request reduced, but did not remove, the overlaps.' : ' The repair request fixed the overlaps.'
      };
    }
    return { result, model, note: ' The repair request did not fix the overlaps, so the original problems are shown.' };
  } catch (err) {
    if (err.kind === 'cancelled') throw err;
    return { result, model, note: ' The repair request failed, so the original problems are shown.' };
  }
}
