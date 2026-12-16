/* Event listeners and start-up. */

import { EXAMPLES } from './config';
import { state } from './state';
import { all, dom } from './ui/dom';
import { setKeyStatus } from './ui/status';
import { updatePlotArea, setPlotInputs, updateCharCount, resetInputs } from './ui/plot-form';
import {
  loadStoredKey, openSettings, closeSettings, onSettingsClosed, saveKey, removeKey, testKey, findModels, onModelChange
} from './ui/settings';
import { updateCost } from './ui/results';
import { downloadPlan, downloadLayoutJson, toggleFullscreen } from './ui/export';
import { loadSample, undoEdit } from './app/design';
import { cancelGeneration } from './app/requests';
import { generateLayout } from './app/generate';
import { editLayout } from './app/ai-edit';
import { drawPlan, onPlanClick, onPlanKey } from './render2d/floor-plan';
import { three, pointerLockSupported, initialize3D } from './render3d/runtime';
import {
  applyWallMode, setWallMode, applyFurnitureVisibility, applyLabelVisibility, applyFloorMode,
  toggleFurniture, toggleLabels, resetCameraView, visitRoom, selectRoom, showTab, applyQuality,
  rebuildKeepingCamera
} from './render3d/view';
import { requestWalkMode, enterWalkMode, clearKeys, exitWalkMode, onKey } from './render3d/walk';
import { startTour, goToStop, toggleTourPlay, endTour } from './render3d/tour';

function bindEvents() {
  // Plot inputs and presets.
  all('.preset').forEach((btn) => {
    btn.addEventListener('click', () => setPlotInputs(Number(btn.dataset.width), Number(btn.dataset.length)));
  });
  dom.plotWidth.addEventListener('input', updatePlotArea);
  dom.plotLength.addEventListener('input', updatePlotArea);

  // Requirements and examples (examples never call the API).
  dom.requirements.addEventListener('input', updateCharCount);
  all('.example').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.requirements.value = EXAMPLES[btn.dataset.example] || '';
      updateCharCount();
      dom.requirements.focus();
    });
  });

  dom.generateBtn.addEventListener('click', generateLayout);
  dom.cancelBtn.addEventListener('click', cancelGeneration);
  dom.sampleBtn.addEventListener('click', () => loadSample(true));
  dom.resetBtn.addEventListener('click', resetInputs);

  // Sidebar collapse (desktop): gives the model more room.
  dom.sidebarToggleBtn.addEventListener('click', () => {
    const collapsed = dom.appLayout.classList.toggle('sidebar-collapsed');
    dom.sidebarToggleBtn.setAttribute('aria-pressed', String(collapsed));
    dom.sidebarToggleBtn.title = collapsed ? 'Show the input panel' : 'Hide the input panel';
    dom.sidebarToggleBtn.setAttribute('aria-label', dom.sidebarToggleBtn.title);
  });

  // Settings.
  dom.settingsBtn.addEventListener('click', openSettings);
  dom.settingsLink.addEventListener('click', openSettings);
  dom.closeSettingsBtn.addEventListener('click', closeSettings);
  dom.settingsModal.addEventListener('close', onSettingsClosed);
  dom.settingsModal.addEventListener('click', (e) => { if (e.target === dom.settingsModal) closeSettings(); });
  dom.saveKeyBtn.addEventListener('click', saveKey);
  dom.removeKeyBtn.addEventListener('click', removeKey);
  dom.testKeyBtn.addEventListener('click', testKey);
  dom.findModelsBtn.addEventListener('click', findModels);
  dom.modelSelect.addEventListener('change', onModelChange);
  dom.toggleKeyBtn.addEventListener('click', () => {
    const show = dom.apiKeyInput.type === 'password';
    dom.apiKeyInput.type = show ? 'text' : 'password';
    dom.toggleKeyBtn.textContent = show ? 'Hide' : 'Show';
    dom.toggleKeyBtn.setAttribute('aria-pressed', String(show));
  });
  dom.apiKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveKey(); });

  // Modes and toolbar.
  dom.tab2d.addEventListener('click', () => showTab('2d'));
  dom.tab3d.addEventListener('click', () => showTab('3d'));
  dom.tabWalk.addEventListener('click', requestWalkMode);
  dom.furnitureBtn.addEventListener('click', toggleFurniture);
  dom.labelsBtn.addEventListener('click', toggleLabels);
  dom.wallModeGroup.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => setWallMode(btn.dataset.wall)));
  dom.tourBtn.addEventListener('click', startTour);
  dom.resetViewBtn.addEventListener('click', resetCameraView);
  dom.downloadPngBtn.addEventListener('click', () => { dom.downloadMenu.open = false; downloadPlan(); });
  dom.downloadJsonBtn.addEventListener('click', () => { dom.downloadMenu.open = false; downloadLayoutJson(); });
  dom.fullscreenBtn.addEventListener('click', toggleFullscreen);
  dom.themeSelect.addEventListener('change', () => { state.view.theme = /** @type {any} */ (dom.themeSelect.value); rebuildKeepingCamera(); });
  dom.qualitySelect.addEventListener('change', () => { state.view.quality = /** @type {any} */ (dom.qualitySelect.value); applyQuality(); });
  dom.colorCodedToggle.addEventListener('change', () => { state.view.colorCoded = dom.colorCodedToggle.checked; applyFloorMode(); });
  dom.autoRotateToggle.addEventListener('change', () => {
    state.view.autoRotate = dom.autoRotateToggle.checked;
    if (three.orbit && !three.tour && !three.walkMode) three.orbit.autoRotate = state.view.autoRotate;
  });
  // Close dropdown panels when clicking elsewhere.
  document.addEventListener('click', (e) => {
    [dom.downloadMenu, dom.viewOptions].forEach((menu) => { if (menu.open && !menu.contains(/** @type {Node} */ (e.target))) menu.open = false; });
  });

  // Room info card, 2D selection.
  dom.planCanvas.addEventListener('click', onPlanClick);
  dom.planCanvas.addEventListener('keydown', onPlanKey);
  dom.closeRoomInfoBtn.addEventListener('click', () => selectRoom(-1));
  dom.visitRoomBtn.addEventListener('click', () => visitRoom(state.selectedRoom));

  // Walkthrough.
  dom.walkStartBtn.addEventListener('click', enterWalkMode);
  dom.walkCancelBtn.addEventListener('click', () => { dom.walkOverlay.hidden = true; exitWalkMode(); });
  document.addEventListener('keydown', (e) => {
    onKey(e, true);
  });
  document.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', clearKeys);
  document.addEventListener('pointerlockerror', () => {
    exitWalkMode();
    dom.viewHint.textContent = 'The browser refused pointer lock. Click “Walk Inside” and then “Start walking” again.';
  });

  // Guided tour.
  dom.tourPrevBtn.addEventListener('click', () => goToStop(three.tour ? three.tour.index - 1 : 0));
  dom.tourNextBtn.addEventListener('click', () => goToStop(three.tour ? three.tour.index + 1 : 0));
  dom.tourPlayBtn.addEventListener('click', toggleTourPlay);
  dom.tourEndBtn.addEventListener('click', endTour);

  // AI editing, undo and cost.
  dom.editForm.addEventListener('submit', editLayout);
  dom.undoBtn.addEventListener('click', undoEdit);
  dom.reviewKeepBtn.addEventListener('click', () => dom.reviewDialog.close());
  dom.reviewApplyBtn.addEventListener('click', () => dom.reviewDialog.close('apply'));
  all('.edit-example').forEach((btn) => {
    btn.addEventListener('click', () => { dom.editInput.value = btn.textContent; dom.editInput.focus(); });
  });
  dom.rateInput.addEventListener('input', updateCost);

  // Redraw the 2D plan whenever its container changes size (resize, fullscreen, panel toggle).
  new ResizeObserver(() => { if (state.activeTab === '2d') drawPlan(); }).observe(dom.view2d);
}

function init() {
  loadStoredKey();
  bindEvents();
  updatePlotArea();
  updateCharCount();
  if (!pointerLockSupported) {
    dom.tabWalk.disabled = true;
    dom.tabWalk.title = 'Walk Inside needs a mouse and a desktop browser. Use 3D Home or the Guided Tour on this device.';
  }
  loadSample(false); // clearly labelled sample preview so the screen is never empty
  setKeyStatus();
  applyFurnitureVisibility();
  applyLabelVisibility();
  applyWallMode();
  // Warm up Three.js in the background; the 2D plan never depends on it.
  setTimeout(() => { initialize3D(); }, 800);
}

init();
