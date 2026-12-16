/* Wall modes, camera, labels, selection and tabs. These never change the layout. */

import { WALL_HEIGHT, LOW_WALL_HEIGHT, ORBIT_FOV, OPEN_TYPES, TYPE_LABELS } from '../config';
import { round2, fmtArea } from '../util';
import { state } from '../state';
import { dom } from '../ui/dom';
import { renderFurnitureNotice } from '../ui/results';
import { drawPlan } from '../render2d/floor-plan';
import { THREE, three, initialize3D, qualitySettings, resize3D } from './runtime';
import { worldZ, buildHouseModel } from './house';
import { endTour } from './tour';

function currentWallHeight() {
  const mode = three.walkMode ? 'full' : state.view.wallMode;
  return mode === 'full' ? WALL_HEIGHT : mode === 'low' ? LOW_WALL_HEIGHT : 0;
}

export function applyWallMode() {
  const mode = three.walkMode ? 'full' : state.view.wallMode;
  dom.wallModeGroup.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wall === state.view.wallMode)));
  if (!three.ready || !three.wallMeshes) return;
  const h = currentWallHeight();
  three.wallMeshes.forEach((m) => { m.visible = h > 0; m.scale.y = Math.max(h, 0.01); m.position.y = h / 2; });
  three.headerMeshes.forEach((m) => { m.visible = mode === 'full'; });
  three.skirtings.forEach((m) => { m.visible = h > 0; });
  if (three.doorDetails) three.doorDetails.visible = mode === 'full';
  three.wallMounted.forEach((m) => { m.visible = mode === 'full'; });
  if (three.labelsGroup) {
    three.labelsGroup.children.forEach((s) => { s.position.y = (s.userData.open ? 3.5 : Math.max(h, 1)) + 1.6; });
  }
}

export function setWallMode(mode) {
  state.view.wallMode = mode;
  applyWallMode();
}

export function applyFurnitureVisibility() {
  dom.furnitureBtn.setAttribute('aria-pressed', String(state.view.furniture));
  if (three.furnitureGroup) three.furnitureGroup.visible = state.view.furniture;
}

export function applyLabelVisibility() {
  dom.labelsBtn.setAttribute('aria-pressed', String(state.view.labels));
  if (three.labelsGroup) three.labelsGroup.visible = state.view.labels && !three.walkMode;
}

export function applyFloorMode() {
  three.floorMeshes.forEach((f) => { f.material = state.view.colorCoded ? f.userData.codedMat : f.userData.realMat; });
}

export function toggleFurniture() {
  state.view.furniture = !state.view.furniture;
  applyFurnitureVisibility();
  renderFurnitureNotice();
  drawPlan();
}

export function toggleLabels() {
  state.view.labels = !state.view.labels;
  applyLabelVisibility();
}

// Camera position that frames the whole plot, whatever its size or the viewport shape.
export function overviewView(fromBack = false) {
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const radius = 0.5 * Math.hypot(W, L) + 4;
  const cam = three.camera;
  const vFov = THREE.MathUtils.degToRad(ORBIT_FOV);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * cam.aspect);
  const distance = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 0.82;
  const dir = fromBack ? new THREE.Vector3(-0.55, 0.85, -0.6) : new THREE.Vector3(0.5, 0.82, 0.62);
  dir.normalize();
  const target = new THREE.Vector3(W / 2, 0, worldZ(L / 2) + 1.5);
  return { pos: target.clone().addScaledVector(dir, distance), target, distance };
}

export function frameCamera(animated) {
  if (!three.ready || !state.layout) return;
  const view = overviewView();
  three.orbit.minDistance = 4;
  three.orbit.maxDistance = view.distance * 3;
  if (animated) tweenCamera(view.pos, view.target);
  else {
    three.tween = null;
    three.camera.position.copy(view.pos);
    three.orbit.target.copy(view.target);
    three.orbit.update();
  }
}

export function resetCameraView() {
  if (three.walkMode) return;
  frameCamera(true);
}

export function tweenCamera(pos, target, duration = 1100) {
  three.tween = {
    fromPos: three.camera.position.clone(), toPos: pos.clone(),
    fromTarget: three.orbit.target.clone(), toTarget: target.clone(),
    start: performance.now(), duration
  };
}

// Elevated view looking into one room from the front-right (computed from room geometry).
export function roomViewpoint(room) {
  const target = new THREE.Vector3(room.x_ft + room.width_ft / 2, 1, worldZ(room.y_ft + room.length_ft / 2));
  const dist = Math.max(room.width_ft, room.length_ft) * 1.15 + 9;
  const dir = new THREE.Vector3(0.42, 0.85, 0.55).normalize();
  return { pos: target.clone().addScaledVector(dir, dist), target };
}

export function visitRoom(index) {
  const room = state.layout && state.layout.rooms[index];
  if (!room || !three.ready || three.walkMode) return;
  if (state.view.wallMode === 'full') setWallMode('low'); // easier to see inside from above
  const v = roomViewpoint(room);
  tweenCamera(v.pos, v.target);
}

export function updateHighlight() {
  if (!three.highlight) return;
  const room = state.layout && state.layout.rooms[state.selectedRoom];
  if (!room) { three.highlight.visible = false; return; }
  three.highlight.scale.set(room.width_ft, room.length_ft, 1);
  three.highlight.position.set(room.x_ft + room.width_ft / 2, 0.06, worldZ(room.y_ft + room.length_ft / 2));
  three.highlight.visible = true;
}

/**
 * selectRoom(index)
 * Single entry point for selection from the 3D view, 2D plan or schedule.
 * Dimensions always come from the validated layout, never from meshes.
 */
export function selectRoom(index) {
  if (!state.layout) return;
  state.selectedRoom = index >= 0 && index < state.layout.rooms.length ? index : -1;
  updateHighlight();
  dom.roomTableBody.querySelectorAll('tr').forEach((tr, i) => tr.classList.toggle('row-selected', i === state.selectedRoom));
  if (state.activeTab === '2d') drawPlan();
  if (state.selectedRoom < 0) { hideRoomInfo(); return; }
  const r = state.layout.rooms[state.selectedRoom];
  dom.roomInfoName.textContent = `${state.selectedRoom + 1}. ${r.name}`;
  const warn = state.validation.flagged.has(state.selectedRoom) ? ' · ⚠ overlaps another room' : '';
  dom.roomInfoMeta.textContent = `${TYPE_LABELS[r.type]}${OPEN_TYPES.has(r.type) ? ' (open)' : ''} · ${round2(r.width_ft)} × ${round2(r.length_ft)} ft · ${fmtArea(r.width_ft * r.length_ft)}${warn}`;
  dom.visitRoomBtn.hidden = state.activeTab !== '3d' || !three.ready;
  dom.roomInfo.hidden = false;
}

export function hideRoomInfo() {
  dom.roomInfo.hidden = true;
}

export function onScenePointerUp(event) {
  const down = three.pointerDown;
  three.pointerDown = null;
  if (!down || three.walkMode || !state.layout) return;
  // Ignore drags (orbiting) — only treat short, nearly still presses as clicks.
  if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5 || performance.now() - down.t > 600) return;
  const rect = three.renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  three.raycaster.setFromCamera(ndc, three.camera);
  const hit = three.raycaster.intersectObjects(three.floorMeshes, false)[0];
  selectRoom(hit ? hit.object.userData.roomIndex : -1);
}

export async function showTab(tab) {
  state.activeTab = tab;
  const is3d = tab === '3d';
  dom.tab2d.classList.toggle('active', !is3d);
  dom.tab3d.classList.toggle('active', is3d && !three.walkMode);
  dom.tab2d.setAttribute('aria-selected', String(!is3d));
  dom.tab3d.setAttribute('aria-selected', String(is3d));
  dom.view2d.hidden = is3d;
  dom.view3d.hidden = !is3d;
  dom.tools3d.hidden = !is3d;
  dom.viewHint.textContent = is3d
    ? 'Drag to orbit · right-drag or two fingers to pan · scroll or pinch to zoom · click a room for details.'
    : 'Street (front) is at the bottom. Click a room for details; numbers match the room schedule.';
  if (state.selectedRoom >= 0) selectRoom(state.selectedRoom); // refresh the info card for this view
  if (!is3d) {
    if (three.tour) endTour();
    drawPlan();
    return;
  }
  const ok = await initialize3D();
  if (!ok || state.activeTab !== '3d') return;
  resize3D();
  if (three.builtVersion !== state.layoutVersion) buildHouseModel();
}

export function applyQuality() {
  if (!three.ready) return;
  const q = qualitySettings();
  three.renderer.setPixelRatio(q.pixelRatio);
  three.renderer.shadowMap.enabled = q.shadows;
  three.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
  if (three.sun.shadow.map) { three.sun.shadow.map.dispose(); three.sun.shadow.map = null; }
  // Shadow on/off changes shader programs, so ask every material to recompile.
  three.scene.traverse((o) => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
  resize3D();
  rebuildKeepingCamera();
}

export function rebuildKeepingCamera() {
  if (!three.ready) return;
  if (state.activeTab === '3d') buildHouseModel({ keepCamera: true });
  else three.builtVersion = -1; // rebuild the next time the 3D view opens
}
