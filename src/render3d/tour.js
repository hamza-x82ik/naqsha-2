/* Guided camera tour. Views are computed from room geometry; no API call. */

import { TYPE_LABELS } from '../config';
import { round2, fmtArea, clamp } from '../util';
import { state } from '../state';
import { gateRange } from '../geometry/openings';
import { dom } from '../ui/dom';
import { THREE, three } from './runtime';
import { worldZ } from './house';
import { setWallMode, overviewView, tweenCamera, roomViewpoint, updateHighlight, hideRoomInfo, showTab } from './view';

const TOUR_ORDER = ['carporch', 'lawn', 'drawing', 'lounge', 'kitchen', 'bedroom', 'bathroom', 'store'];

function buildTourStops() {
  const layout = state.layout;
  const gate = gateRange(layout);
  const gx = (gate.start + gate.end) / 2;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  /** @type {{ title: string, text: string, room: number, view: { pos: any, target: any } }[]} */
  const stops = [{ title: 'Your home', text: `Plot ${W} × ${L} ft · ${layout.rooms.length} rooms`, view: overviewView(), room: -1 }];
  stops.push({
    title: 'Front entrance', text: 'Street, gate and front area', room: -1,
    view: { pos: new THREE.Vector3(gx + 4, 13, 22), target: new THREE.Vector3(gx, 2, worldZ(Math.min(L, 24) / 2)) }
  });
  const rooms = layout.rooms
    .map((room, index) => ({ room, index }))
    .filter(({ room }) => TOUR_ORDER.includes(room.type))
    .sort((a, b) => (TOUR_ORDER.indexOf(a.room.type) - TOUR_ORDER.indexOf(b.room.type)) || (a.room.y_ft - b.room.y_ft));
  rooms.forEach(({ room, index }) => {
    const warn = state.validation.flagged.has(index) ? ' · ⚠ overlaps another room' : '';
    stops.push({
      title: room.name, room: index, view: roomViewpoint(room),
      text: `${TYPE_LABELS[room.type]} · ${round2(room.width_ft)} × ${round2(room.length_ft)} ft · ${fmtArea(room.width_ft * room.length_ft)}${warn}`
    });
  });
  stops.push({ title: 'Overview', text: 'That’s the whole concept. Furniture is illustrative.', view: overviewView(true), room: -1 });
  return stops;
}

export async function startTour() {
  if (!state.layout) return;
  if (state.activeTab !== '3d') await showTab('3d');
  if (!three.ready || three.walkMode) return;
  endTour(); // restarting must not keep the old timer or wall mode
  three.tour = { stops: buildTourStops(), index: 0, savedWallMode: state.view.wallMode, timer: null };
  if (state.view.wallMode === 'full') setWallMode('low');
  three.orbit.autoRotate = false;
  dom.tourBar.hidden = false;
  goToStop(0);
}

export function goToStop(i) {
  const tour = three.tour;
  if (!tour) return;
  tour.index = clamp(i, 0, tour.stops.length - 1);
  const stop = tour.stops[tour.index];
  tweenCamera(stop.view.pos, stop.view.target, 1300);
  state.selectedRoom = stop.room;
  updateHighlight();
  hideRoomInfo();
  dom.tourTitle.textContent = stop.title;
  dom.tourText.textContent = stop.text;
  dom.tourStep.textContent = `${tour.index + 1} / ${tour.stops.length}`;
  dom.tourPrevBtn.disabled = tour.index === 0;
  dom.tourNextBtn.disabled = tour.index === tour.stops.length - 1;
}

export function toggleTourPlay() {
  const tour = three.tour;
  if (!tour) return;
  if (tour.timer) { clearInterval(tour.timer); tour.timer = null; }
  else {
    if (tour.index === tour.stops.length - 1) goToStop(0);
    tour.timer = setInterval(() => {
      if (!three.tour) return;
      if (three.tour.index >= three.tour.stops.length - 1) { toggleTourPlay(); return; }
      goToStop(three.tour.index + 1);
    }, 4500);
  }
  dom.tourPlayBtn.textContent = tour.timer ? 'Pause' : 'Auto-play';
  dom.tourPlayBtn.setAttribute('aria-pressed', String(Boolean(tour.timer)));
}

export function endTour() {
  const tour = three.tour;
  if (!tour) return;
  if (tour.timer) clearInterval(tour.timer);
  three.tour = null;
  dom.tourBar.hidden = true;
  dom.tourPlayBtn.textContent = 'Auto-play';
  setWallMode(tour.savedWallMode);
  state.selectedRoom = -1;
  updateHighlight();
  if (three.orbit) three.orbit.autoRotate = state.view.autoRotate;
}
