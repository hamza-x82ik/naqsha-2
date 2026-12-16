/* Builds the 3D house from the same validated layout as the 2D plan. */

import {
  WALL_HEIGHT, WALL_THICKNESS, DOOR_HEIGHT, BOUNDARY_WALL_HEIGHT, BOUNDARY_WALL_THICKNESS, OPEN_TYPES,
  FONT
} from '../config';
import { round2, clamp } from '../util';
import { state } from '../state';
import { doorSegment, frontOpenings, gateRange } from '../geometry/openings';
import { buildWallSegments } from '../geometry/walls';
import { THREE, UNIT, three, buildRes, qualitySettings } from './runtime';
import { TEX_FT, regMat, regGeo, createMaterials } from './materials';
import { buildFurniture } from './furniture-models';
import { applyWallMode, applyFurnitureVisibility, applyLabelVisibility, frameCamera, updateHighlight } from './view';

export const worldZ = (y) => -y; // JSON y (towards back) -> world -Z (see header comment)

// Removes the previous house and frees ONLY per-build resources.
// Shared unit geometries and cached textures are kept for reuse.
function disposeHouse() {
  three.houseGroup.traverse((obj) => { if (obj.isInstancedMesh) obj.dispose(); });
  three.houseGroup.clear();
  buildRes.geometries.forEach((g) => g.dispose());
  buildRes.materials.forEach((m) => m.dispose());
  buildRes.textures.forEach((t) => t.dispose());
  buildRes.geometries = [];
  buildRes.materials = [];
  buildRes.textures = [];
  Object.assign(three, { colliders: [], furnitureColliders: [], floorMeshes: [], wallMeshes: [], headerMeshes: [], skirtings: [], wallMounted: [], doorDetails: null, labelsGroup: null, furnitureGroup: null, highlight: null });
}

// Places a unit box spanning a wall segment between heights bottom..top.
// Horizontal walls are extended by half the thickness at true wall ends so corners close neatly.
function addWallBox(seg, bottom, top, thickness, material, opts = {}) {
  let start = seg.start, end = seg.end;
  if (seg.orientation === 'h') {
    if (seg.capStart) start -= thickness / 2;
    if (seg.capEnd) end += thickness / 2;
  }
  const len = end - start, height = top - bottom, mid = (start + end) / 2;
  const mesh = new THREE.Mesh(UNIT.box, material);
  if (seg.orientation === 'h') { mesh.scale.set(len, height, thickness); mesh.position.set(mid, bottom + height / 2, worldZ(seg.line)); }
  else { mesh.scale.set(thickness, height, len); mesh.position.set(seg.line, bottom + height / 2, worldZ(mid)); }
  mesh.castShadow = three.shadowsOn && opts.shadow !== false;
  mesh.receiveShadow = three.shadowsOn;
  (opts.parent || three.houseGroup).add(mesh);
  if (opts.collide) {
    if (seg.orientation === 'h') three.colliders.push({ minX: start, maxX: end, minZ: worldZ(seg.line) - thickness / 2, maxZ: worldZ(seg.line) + thickness / 2 });
    else three.colliders.push({ minX: seg.line - thickness / 2, maxX: seg.line + thickness / 2, minZ: worldZ(end), maxZ: worldZ(start) });
  }
  return mesh;
}

// Floor plane whose UVs are scaled to feet, so one shared texture tiles at real size.
function floorGeometry(w, l) {
  const geo = regGeo(new THREE.PlaneGeometry(w, l));
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / TEX_FT, uv.getY(i) * l / TEX_FT);
  return geo;
}

// Compact two-line room annotation (name + size) as a canvas sprite.
function makeLabelSprite(room, warn, worldH) {
  const name = `${warn ? '⚠ ' : ''}${room.name}`;
  const dims = `${round2(room.width_ft)} × ${round2(room.length_ft)} ft`;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const f1 = `700 30px ${FONT}`, f2 = `22px ${FONT}`;
  g.font = f1;
  const w1 = g.measureText(name).width;
  g.font = f2;
  const w2 = g.measureText(dims).width;
  canvas.width = Math.min(1024, Math.ceil(Math.max(w1, w2) + 36));
  canvas.height = 78;
  const w = canvas.width, h = canvas.height, r = 14;
  g.fillStyle = warn ? 'rgba(198,40,40,0.92)' : 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.moveTo(r, 0); g.lineTo(w - r, 0); g.quadraticCurveTo(w, 0, w, r); g.lineTo(w, h - r); g.quadraticCurveTo(w, h, w - r, h);
  g.lineTo(r, h); g.quadraticCurveTo(0, h, 0, h - r); g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0);
  g.fill();
  g.strokeStyle = warn ? 'rgba(255,255,255,0.6)' : 'rgba(23,63,53,0.25)';
  g.lineWidth = 2;
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = warn ? '#ffffff' : '#173F35';
  g.font = f1;
  g.fillText(name, w / 2, 27);
  g.fillStyle = warn ? '#ffe9e9' : '#5d5d5a';
  g.font = f2;
  g.fillText(dims, w / 2, 56);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  buildRes.textures.push(texture);
  const sprite = new THREE.Sprite(regMat(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })));
  sprite.scale.set(worldH * (w / h), worldH, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// Door frames, thresholds and an open door leaf (display only; they never block the opening).
function addDoorDetails(layout, M) {
  const details = new THREE.Group();
  const thresholds = new THREE.Group();
  const t = WALL_THICKNESS;
  const seen = new Set();
  layout.rooms.forEach((room) => {
    if (OPEN_TYPES.has(room.type)) return;
    const seg = doorSegment(room);
    if (!seg || seg.width < 2) return;
    const key = `${seg.orientation}:${seg.line.toFixed(2)}:${seg.start.toFixed(2)}`;
    const jamb = 0.2;
    const along = (a, h, b, y, alongPos) => {
      // Helper: box positioned on the door line. a = size along wall, b = size across wall.
      const mesh = new THREE.Mesh(UNIT.box, M.frame);
      if (seg.orientation === 'h') { mesh.scale.set(a, h, b); mesh.position.set(alongPos, y, worldZ(seg.line)); }
      else { mesh.scale.set(b, h, a); mesh.position.set(seg.line, y, worldZ(alongPos)); }
      mesh.castShadow = three.shadowsOn;
      return mesh;
    };
    if (!seen.has(key)) {
      seen.add(key);
      details.add(along(jamb, DOOR_HEIGHT, t + 0.12, DOOR_HEIGHT / 2, seg.start + jamb / 2 - 0.08)); // left jamb
      details.add(along(jamb, DOOR_HEIGHT, t + 0.12, DOOR_HEIGHT / 2, seg.end - jamb / 2 + 0.08));   // right jamb
      details.add(along(seg.width + 0.24, 0.22, t + 0.12, DOOR_HEIGHT + 0.11, (seg.start + seg.end) / 2)); // head
      const th = along(seg.width, 0.04, t, 0.03, (seg.start + seg.end) / 2);                          // threshold
      th.material = M.stone;
      th.castShadow = false;
      thresholds.add(th);
    }
    // Door leaf, swung fully open against the room side (perpendicular to the wall, at the hinge).
    const leafW = seg.width - 0.3;
    const hx = seg.hinge.x + seg.along.x * 0.15, hy = seg.hinge.y + seg.along.y * 0.15;
    const cx = hx + seg.inward.x * (leafW / 2 + t / 2), cy = hy + seg.inward.y * (leafW / 2 + t / 2);
    const leaf = new THREE.Mesh(UNIT.box, M.wood);
    if (seg.orientation === 'h') leaf.scale.set(0.12, 6.8, leafW); else leaf.scale.set(leafW, 6.8, 0.12);
    leaf.position.set(cx + seg.along.x * 0.06, 3.42, worldZ(cy + seg.along.y * 0.06));
    leaf.castShadow = three.shadowsOn;
    details.add(leaf);
  });
  three.houseGroup.add(details, thresholds);
  three.doorDetails = details;
}

/**
 * buildHouseModel(opts)
 * Rebuilds the whole 3D model from the SAME validated layout used by the
 * 2D plan. View settings (walls, labels, furniture, theme) are applied on top.
 */
export function buildHouseModel(opts = {}) {
  if (!three.ready || !state.layout) return;
  if (three.walkMode) three.pointer.unlock();
  disposeHouse();
  three.shadowsOn = qualitySettings().shadows;
  const layout = state.layout;
  const flagged = state.validation.flagged;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const span = Math.max(W, L);
  const group = three.houseGroup;
  const M = createMaterials(state.view.theme);
  three.materials = M;

  // Raised plot platform with a concrete finish and defined edges.
  const platform = new THREE.Mesh(UNIT.box, M.platform);
  platform.scale.set(W + 3, 0.5, L + 3);
  platform.position.set(W / 2, -0.25, worldZ(L / 2) + 0);
  platform.receiveShadow = three.shadowsOn;
  group.add(platform);
  const plotSoil = new THREE.Mesh(UNIT.plane, regMat(new THREE.MeshStandardMaterial({ color: '#e7e1d0', roughness: 1 })));
  plotSoil.scale.set(W, L, 1);
  plotSoil.rotation.x = -Math.PI / 2;
  plotSoil.position.set(W / 2, 0.005, worldZ(L / 2));
  plotSoil.receiveShadow = three.shadowsOn;
  group.add(plotSoil);

  // Room floors with procedural finishes (or colour-coded mode).
  layout.rooms.forEach((r, i) => {
    const open = OPEN_TYPES.has(r.type);
    const realMat = flagged.has(i) ? regMat(new THREE.MeshStandardMaterial({ color: '#e8a1a1', roughness: 0.9 })) : M.floors[r.type];
    const floor = new THREE.Mesh(floorGeometry(r.width_ft - 0.02, r.length_ft - 0.02), state.view.colorCoded ? M.coded[r.type] : realMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(r.x_ft + r.width_ft / 2, open ? 0.015 : 0.02, worldZ(r.y_ft + r.length_ft / 2));
    floor.receiveShadow = three.shadowsOn;
    floor.userData = { roomIndex: i, realMat, codedMat: M.coded[r.type] };
    group.add(floor);
    three.floorMeshes.push(floor);
  });

  // Walls (shared-wall merged), headers above doors, skirting boards.
  const { solids, headers } = buildWallSegments(layout);
  solids.forEach((seg) => {
    three.wallMeshes.push(addWallBox(seg, 0, WALL_HEIGHT, WALL_THICKNESS, M.wallFaces, { collide: true }));
    three.skirtings.push(addWallBox(seg, 0, 0.35, WALL_THICKNESS + 0.06, M.skirting, { shadow: false }));
  });
  headers.forEach((seg) => three.headerMeshes.push(addWallBox({ ...seg, capStart: false, capEnd: false }, DOOR_HEIGHT, WALL_HEIGHT, WALL_THICKNESS, M.wallFaces)));
  addDoorDetails(layout, M);

  // Low boundary wall with gate pillars, open at the gate and at every street-facing door.
  const gate = gateRange(layout);
  const gaps = frontOpenings(layout);
  const boundary = [
    ...[...gaps, [W, W]].map(([start], i) => ({ orientation: 'h', line: 0, start: i ? gaps[i - 1][1] : 0, end: start, capStart: i === 0, capEnd: i === gaps.length })),
    { orientation: 'h', line: L, start: 0, end: W, capStart: true, capEnd: true },
    { orientation: 'v', line: 0, start: 0, end: L },
    { orientation: 'v', line: W, start: 0, end: L }
  ];
  boundary.forEach((seg) => { if (seg.end - seg.start > 0.05) addWallBox(seg, 0, BOUNDARY_WALL_HEIGHT, BOUNDARY_WALL_THICKNESS, M.boundary, { collide: true }); });
  [gate.start, gate.end].forEach((gx) => {
    const pillar = new THREE.Mesh(UNIT.box, M.boundary);
    pillar.scale.set(1, 4.2, 1);
    pillar.position.set(gx, 2.1, 0);
    pillar.castShadow = three.shadowsOn;
    group.add(pillar);
    const cap = new THREE.Mesh(UNIT.box, M.wallTop);
    cap.scale.set(1.2, 0.2, 1.2);
    cap.position.set(gx, 4.3, 0);
    group.add(cap);
  });

  // Sidewalk, curb and a proportional street in front of the plot (world z > 0).
  const streetW = W + 30;
  const addFlat = (mat, w, d, x, z, y) => {
    const m = new THREE.Mesh(UNIT.plane, mat);
    m.scale.set(w, d, 1);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = three.shadowsOn;
    group.add(m);
    return m;
  };
  addFlat(M.curb, streetW, 3.5, W / 2, 3.25, -0.2);
  addFlat(M.street, streetW, 14, W / 2, 12, -0.24);
  const dashMat = regMat(new THREE.MeshBasicMaterial({ color: '#efeadc' }));
  for (let dx = -12; dx < W + 12; dx += 6) addFlat(dashMat, 3, 0.3, dx + 1.5, 12, -0.23);

  // Furniture & decor (illustrative), labels and the selection highlight.
  three.furnitureGroup = buildFurniture(M);
  group.add(three.furnitureGroup);

  three.labelsGroup = new THREE.Group();
  const labelH = clamp(span / 30, 1.1, 2.6);
  layout.rooms.forEach((r, i) => {
    const sprite = makeLabelSprite(r, flagged.has(i), labelH);
    sprite.userData = { room: r, open: OPEN_TYPES.has(r.type) };
    sprite.position.set(r.x_ft + r.width_ft / 2, 0, worldZ(r.y_ft + r.length_ft / 2));
    three.labelsGroup.add(sprite);
  });
  group.add(three.labelsGroup);

  three.highlight = new THREE.Mesh(UNIT.plane, M.highlight);
  three.highlight.rotation.x = -Math.PI / 2;
  three.highlight.visible = false;
  three.highlight.renderOrder = 5;
  group.add(three.highlight);

  // Fit sunlight, shadows and fog to the plot size.
  three.sun.position.set(W / 2 - span * 0.55, span * 1.25, worldZ(L / 2) + span * 0.75);
  three.sun.target.position.set(W / 2, 0, worldZ(L / 2));
  const sc = three.sun.shadow.camera;
  sc.left = -span * 0.85; sc.right = span * 0.85; sc.top = span * 0.85; sc.bottom = -span * 0.85;
  sc.near = 1; sc.far = span * 4;
  sc.updateProjectionMatrix();
  three.scene.fog = new THREE.Fog('#eef0eb', span * 2.6, span * 6);

  three.walkStart = null;
  three.builtVersion = state.layoutVersion;
  applyWallMode();
  applyFurnitureVisibility();
  applyLabelVisibility();
  updateHighlight();
  if (!opts.keepCamera) frameCamera(false);
}
