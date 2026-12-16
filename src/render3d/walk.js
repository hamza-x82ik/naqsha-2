/* First-person walkthrough: pointer lock and simple collision. */

import { EYE_HEIGHT, WALK_SPEED, PLAYER_RADIUS, ORBIT_FOV, WALK_FOV, OPEN_TYPES } from '../config';
import { clamp } from '../util';
import { state } from '../state';
import { doorSegment, gateRange } from '../geometry/openings';
import { dom } from '../ui/dom';
import { three, pointerLockSupported } from './runtime';
import { worldZ } from './house';
import { applyWallMode, applyLabelVisibility, hideRoomInfo, showTab } from './view';
import { endTour } from './tour';

export async function requestWalkMode() {
  if (!state.layout) return;
  if (!pointerLockSupported) {
    dom.viewHint.textContent = 'Walk Inside needs a mouse and a desktop browser with pointer lock. On phones and tablets, use the 3D Home view (orbit and pinch to zoom) or the Guided Tour.';
    return;
  }
  if (state.activeTab !== '3d') await showTab('3d');
  if (!three.ready) return;
  if (three.tour) endTour();
  dom.tabWalk.classList.add('active');
  dom.tab3d.classList.remove('active');
  dom.walkOverlay.hidden = false;
  dom.walkStartBtn.focus();
}

function allColliders() {
  return state.view.furniture ? three.colliders.concat(three.furnitureColliders) : three.colliders;
}

function collides(x, z) {
  const r = PLAYER_RADIUS;
  return allColliders().some((c) => x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
}

// Spawn near the front gate, on a free spot, facing the main entrance door.
function computeWalkStart() {
  const layout = state.layout;
  const gate = gateRange(layout);
  let entry = null;
  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const seg = doorSegment(r);
    if (!seg) return;
    const mid = { x: seg.hinge.x + seg.along.x * seg.width / 2, y: seg.hinge.y + seg.along.y * seg.width / 2 };
    if (!entry || mid.y < entry.y) entry = mid; // the door nearest the street
  });
  const look = entry || { x: layout.plot.width_ft / 2, y: layout.plot.length_ft / 2 };
  const gx = (gate.start + gate.end) / 2;
  const candidates = [];
  [1.8, 3.2].forEach((y) => [0, 1.5, -1.5, 3, -3, 4.5, -4.5].forEach((dx) => {
    const x = gx + dx;
    if (x > gate.start + 0.4 && x < gate.end - 0.4) candidates.push({ x, y });
  }));
  if (entry && entry.y < 1.8) candidates.splice(0, Infinity, { x: entry.x, y: -3 }); // door on the street: start outside it
  candidates.push({ x: gx, y: -3 }); // on the sidewalk, as a last resort
  const spot = candidates.find((c) => !collides(c.x, worldZ(c.y))) || { x: gx, y: -3 };
  return { x: spot.x, z: worldZ(spot.y), lookX: look.x, lookZ: worldZ(look.y) };
}

function placeWalkCamera() {
  three.walkStart = computeWalkStart();
  const s = three.walkStart;
  three.camera.position.set(s.x, EYE_HEIGHT, s.z);
  three.camera.lookAt(s.lookX, EYE_HEIGHT - 0.3, s.lookZ);
}

export function enterWalkMode() {
  three.savedView = { pos: three.camera.position.clone(), target: three.orbit.target.clone() };
  three.tween = null;
  three.orbit.enabled = false;
  three.orbit.autoRotate = false;
  three.camera.fov = WALK_FOV;
  three.camera.near = 0.1;
  three.camera.updateProjectionMatrix();
  placeWalkCamera();
  three.pointer.lock(); // must follow a user click (browser rule)
}

export function onPointerLock() {
  three.walkMode = true;
  three.lastWalkRoom = '';
  dom.walkOverlay.hidden = true;
  dom.walkHud.hidden = false;
  hideRoomInfo();
  applyWallMode();       // full-height walls while walking
  applyLabelVisibility(); // floating labels hidden while walking
}

export function clearKeys() {
  three.keys.forward = three.keys.back = three.keys.left = three.keys.right = false;
}

export function exitWalkMode() {
  const wasWalking = three.walkMode || three.savedView;
  three.walkMode = false;
  clearKeys();
  dom.walkHud.hidden = true;
  dom.walkOverlay.hidden = true;
  dom.tabWalk.classList.remove('active');
  dom.tab3d.classList.toggle('active', state.activeTab === '3d');
  if (!three.ready || !wasWalking) return;
  three.camera.fov = ORBIT_FOV;
  three.camera.near = 0.3;
  three.camera.updateProjectionMatrix();
  if (three.savedView) {
    three.camera.position.copy(three.savedView.pos);
    three.orbit.target.copy(three.savedView.target);
    three.savedView = null;
  }
  three.orbit.enabled = true;
  three.orbit.autoRotate = state.view.autoRotate;
  three.orbit.update();
  applyWallMode();
  applyLabelVisibility();
}

function roomNameAt(x, z) {
  const px = x, py = -z;
  const room = state.layout.rooms.find((r) => px >= r.x_ft && px <= r.x_ft + r.width_ft && py >= r.y_ft && py <= r.y_ft + r.length_ft);
  if (room) return room.name;
  return py < 0 ? 'Street / entrance' : 'Outside the rooms';
}

export function updateWalk(dt) {
  const k = three.keys;
  const f = (k.forward ? 1 : 0) - (k.back ? 1 : 0);
  const s = (k.right ? 1 : 0) - (k.left ? 1 : 0);
  const pos = three.camera.position;
  if (f || s) {
    const oldX = pos.x, oldZ = pos.z;
    const dist = WALK_SPEED * dt;
    const norm = Math.hypot(f, s);
    three.pointer.moveForward((f / norm) * dist);
    three.pointer.moveRight((s / norm) * dist);
    const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
    const nx = clamp(pos.x, -8, W + 8);
    const nz = clamp(pos.z, worldZ(L) - 4, 9);
    pos.set(oldX, EYE_HEIGHT, oldZ);
    if (collides(oldX, oldZ)) { pos.x = nx; pos.z = nz; }  // never trap the player inside a wall
    else {
      if (!collides(nx, oldZ)) pos.x = nx;                  // test each axis separately so the
      if (!collides(pos.x, nz)) pos.z = nz;                 // player slides along walls
    }
  }
  const name = roomNameAt(pos.x, pos.z);
  if (name !== three.lastWalkRoom) {
    three.lastWalkRoom = name;
    dom.walkRoom.textContent = name;
  }
}

const KEY_MAP = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

function isTypingTarget(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function onKey(event, down) {
  if (!three.walkMode || isTypingTarget(event.target)) return;
  if (down && event.code === 'KeyR') { placeWalkCamera(); return; } // return to entrance
  const action = KEY_MAP[event.code];
  if (!action) return;
  three.keys[action] = down;
  event.preventDefault();
}
