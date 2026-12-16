/* Procedural furniture, built from shared primitives. Each factory uses a LOCAL frame:
   width along X, depth along Z, back at -d/2, front at +d/2, floor at y = 0, sizes in feet. */

import { SIDE_FACING, NON_COLLIDING } from '../furniture/placement';
import { getFurniture } from '../app/design';
import { THREE, UNIT, three } from './runtime';
import { worldZ } from './house';

// Adds one scaled primitive to a group. (x, y, z) is the part's centre.
function part(group, geo, mat, w, h, d, x, y, z, options = {}) {
  const mesh = new THREE.Mesh(UNIT[geo], mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = three.shadowsOn && options.shadow !== false;
  mesh.receiveShadow = three.shadowsOn;
  if (options.wallMounted) { mesh.userData.wallMounted = true; three.wallMounted.push(mesh); }
  group.add(mesh);
  return mesh;
}

function createBed(M, w, d, variant) {
  const g = new THREE.Group();
  const back = -d / 2;
  part(g, 'box', M.wood, w, 0.8, d, 0, 0.4, 0);                                    // frame
  part(g, 'box', M.bedding, w - 0.2, 0.55, d - 0.5, 0, 1.07, 0.15);                // mattress
  part(g, 'box', M.woodDark, w + 0.1, 2.7, 0.25, 0, 1.35, back + 0.125);           // headboard
  const pillows = variant === 'double' ? 2 : 1;
  const pw = (w - 0.6) / pillows;
  for (let i = 0; i < pillows; i++) {
    part(g, 'box', M.cushion, pw - 0.15, 0.32, 1.0, -w / 2 + 0.3 + pw * (i + 0.5), 1.5, back + 0.95, { shadow: false });
  }
  part(g, 'box', M.blanket, w - 0.05, 0.16, d * 0.58, 0, 1.4, d / 2 - d * 0.29 - 0.05);  // duvet over the lower part
  part(g, 'box', M.bedding, w - 0.04, 0.17, 0.35, 0, 1.41, d / 2 - d * 0.58 - 0.05);    // folded edge
  return g;
}

function createBedsideTable(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.wood, w, 1.7, d, 0, 0.85, 0);
  part(g, 'box', M.woodDark, w - 0.2, 0.05, 0.02, 0, 1.1, d / 2 + 0.01, { shadow: false }); // drawer line
  part(g, 'cylinder', M.brass, 0.35, 0.6, 0.35, 0, 2.0, -0.1);                            // lamp stem
  part(g, 'cone', M.lampshade, 0.8, 0.6, 0.8, 0, 2.55, -0.1);                            // shade
  return g;
}

function createWardrobe(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.wood, w, 6.6, d, 0, 3.3, 0);
  part(g, 'box', M.woodDark, 0.05, 6.2, 0.04, 0, 3.3, d / 2 + 0.01, { shadow: false });     // door split
  [-0.25, 0.25].forEach((x) => part(g, 'box', M.brass, 0.08, 0.8, 0.08, x, 3.4, d / 2 + 0.05, { shadow: false }));
  return g;
}

function createSofa(M, w, d, seats) {
  const g = new THREE.Group();
  const back = -d / 2;
  const inner = w - 0.8;
  part(g, 'box', M.woodDark, w - 0.1, 0.25, d - 0.15, 0, 0.125, 0);                     // plinth
  part(g, 'box', M.fabric, inner, 0.9, d - 0.6, 0, 0.7, 0.3);                          // seat base
  part(g, 'box', M.fabric, inner, 2.4, 0.6, 0, 1.45, back + 0.3);                      // backrest
  [-1, 1].forEach((side) => part(g, 'box', M.fabric, 0.4, 1.9, d, side * (w / 2 - 0.2), 0.95, 0)); // armrests
  const sw = inner / seats;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + sw * (i + 0.5);
    part(g, 'box', M.cushion, sw - 0.06, 0.32, d - 0.75, x, 1.31, 0.33, { shadow: false });     // seat cushion
    part(g, 'box', M.accent, sw - 0.25, 1.1, 0.35, x, 1.95, back + 0.78, { shadow: false });    // back cushion
  }
  return g;
}

function createCoffeeTable(M, w, d, h = 1.4) {
  const g = new THREE.Group();
  part(g, 'box', M.wood, w, 0.12, d, 0, h, 0);
  part(g, 'box', M.woodDark, w - 0.4, 0.06, d - 0.4, 0, 0.45, 0, { shadow: false });   // lower shelf
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => part(g, 'cylinder', M.woodDark, 0.15, h, 0.15, sx * (w / 2 - 0.15), h / 2, sz * (d / 2 - 0.15), { shadow: false }));
  return g;
}

function createTVUnit(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.woodDark, w, 1.6, d, 0, 0.8, 0);
  const sw = Math.min(w * 0.8, 4.2), sh = sw * 0.56;
  part(g, 'box', M.black, 0.6, 0.12, 0.4, 0, 1.66, -d / 2 + 0.45);                     // stand
  part(g, 'box', M.black, 0.15, 0.5, 0.15, 0, 1.95, -d / 2 + 0.45);
  part(g, 'box', M.screen, sw, sh, 0.12, 0, 2.2 + sh / 2, -d / 2 + 0.45);              // screen
  return g;
}

function createRug(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.rug, w, 0.03, d, 0, 0.12, 0, { shadow: false });
  return g;
}

function createKitchenCabinet(M, w, d, variant) {
  const g = new THREE.Group();
  part(g, 'box', M.black, w - 0.1, 0.3, d - 0.2, 0, 0.15, -0.1, { shadow: false });     // toe kick
  part(g, 'box', M.cabinet, w - 0.04, 2.6, d - 0.1, 0, 1.6, -0.05);                     // carcass
  part(g, 'box', M.counter, w, 0.14, d + 0.05, 0, 2.97, 0);                              // countertop
  part(g, 'box', M.metal, 0.6, 0.06, 0.06, 0, 2.5, d / 2 - 0.05, { shadow: false });     // handle
  if (variant === 'sink') {
    part(g, 'box', M.metal, w * 0.62, 0.05, d * 0.5, 0, 3.03, 0.05, { shadow: false });
    part(g, 'cylinder', M.metal, 0.12, 0.8, 0.12, 0, 3.4, -d / 2 + 0.3, { shadow: false });
    part(g, 'box', M.metal, 0.1, 0.1, 0.55, 0, 3.78, -d / 2 + 0.55, { shadow: false });
  } else if (variant === 'stove') {
    part(g, 'box', M.black, w * 0.85, 0.05, d * 0.75, 0, 3.06, 0.05, { shadow: false });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => part(g, 'cylinder', M.metal, 0.4, 0.04, 0.4, sx * w * 0.2, 3.1, 0.05 + sz * d * 0.18, { shadow: false }));
  }
  if (variant !== 'stove') part(g, 'box', M.cabinet, w - 0.04, 2.2, 1.1, 0, 5.9, -d / 2 + 0.55, { wallMounted: true }); // upper cabinet
  return g;
}

function createRefrigerator(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.appliance, w, 6, d, 0, 3, 0);
  part(g, 'box', M.black, w - 0.1, 0.03, 0.03, 0, 4.2, d / 2 + 0.01, { shadow: false });
  [2.4, 5].forEach((y) => part(g, 'box', M.metal, 0.08, 0.9, 0.1, w / 2 - 0.3, y, d / 2 + 0.06, { shadow: false }));
  return g;
}

function createSink(M, w, d) {
  // Bathroom vanity with basin, tap and a wall mirror.
  const g = new THREE.Group();
  part(g, 'box', M.wood, w, 2.5, d, 0, 1.25, 0);
  part(g, 'box', M.counter, w + 0.05, 0.12, d + 0.05, 0, 2.56, 0);
  part(g, 'cylinder', M.ceramic, Math.min(1.3, w * 0.55), 0.25, Math.min(1.0, d * 0.6), 0, 2.72, 0.1, { shadow: false });
  part(g, 'cylinder', M.metal, 0.1, 0.5, 0.1, 0, 2.9, -d / 2 + 0.25, { shadow: false });
  part(g, 'box', M.mirror, w * 0.85, 2.0, 0.05, 0, 5.0, -d / 2 + 0.03, { wallMounted: true, shadow: false });
  return g;
}

function createToilet(M, w, d) {
  const g = new THREE.Group();
  const back = -d / 2;
  part(g, 'box', M.ceramic, w * 0.8, 1.3, 0.55, 0, 2.0, back + 0.3);                  // tank
  part(g, 'cylinder', M.ceramic, w * 0.7, 1.15, d * 0.55, 0, 0.6, back + d * 0.62);    // rounded bowl (scaled cylinder)
  part(g, 'cylinder', M.ceramic, w * 0.74, 0.08, d * 0.58, 0, 1.22, back + d * 0.62, { shadow: false }); // seat
  return g;
}

function createShower(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.stone, w, 0.15, d, 0, 0.075, 0, { shadow: false });                 // tray
  part(g, 'box', M.glass, w, 6.3, 0.05, 0, 3.3, d / 2, { shadow: false });              // front glass
  part(g, 'box', M.glass, 0.05, 6.3, d, w / 2, 3.3, 0, { shadow: false });              // side glass
  part(g, 'cylinder', M.metal, 0.6, 0.06, 0.6, 0, 6.6, -d / 2 + 0.6, { wallMounted: true, shadow: false }); // shower head
  return g;
}

function createShelf(M, w, d) {
  const g = new THREE.Group();
  [-1, 1].forEach((sx) => part(g, 'box', M.woodDark, 0.12, 6, d, sx * (w / 2 - 0.06), 3, 0));
  const boxColors = [M.cushion, M.fabric, M.accent];
  [0.5, 2.0, 3.5, 5.0].forEach((y, i) => {
    part(g, 'box', M.wood, w, 0.1, d, 0, y, 0, { shadow: false });
    part(g, 'box', boxColors[i % 3], w * 0.3, 0.8, d * 0.7, -w * 0.2 + (i % 2) * w * 0.35, y + 0.45, 0, { shadow: false });
  });
  return g;
}

function createPlant(M, size) {
  const g = new THREE.Group();
  part(g, 'cylinder', M.pot, size * 0.45, 1.0, size * 0.45, 0, 0.5, 0);
  part(g, 'sphere', M.leaf, size * 0.75, size * 0.9, size * 0.75, 0, 1.0 + size * 0.4, 0);
  part(g, 'sphere', M.leafLight, size * 0.45, size * 0.5, size * 0.45, size * 0.12, 1.3 + size * 0.55, 0.05, { shadow: false });
  return g;
}

function createTree(M) {
  const g = new THREE.Group();
  part(g, 'cylinder', M.trunk, 0.5, 5, 0.5, 0, 2.5, 0);
  part(g, 'sphere', M.leaf, 4.6, 3.8, 4.6, 0, 6.4, 0);
  part(g, 'sphere', M.leafLight, 3.2, 2.8, 3.2, 0.6, 7.6, 0.3);
  return g;
}

// A simple, recognizable car: body, cabin with windows, roof, wheels and lights.
function createCar(M, w, d) {
  const g = new THREE.Group();
  part(g, 'box', M.carPaint, w * 0.96, 1.6, d * 0.98, 0, 1.3, 0);                       // body
  part(g, 'box', M.carGlass, w * 0.84, 1.35, d * 0.46, 0, 2.75, -d * 0.04);             // cabin windows
  part(g, 'box', M.carPaint, w * 0.82, 0.15, d * 0.4, 0, 3.47, -d * 0.05);              // roof
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
    const wheel = part(g, 'cylinder', M.tyre, 2.0, 0.7, 2.0, sx * (w / 2 - 0.3), 1.0, sz * d * 0.31);
    wheel.rotation.z = Math.PI / 2; // turn the cylinder so its axis points sideways
  });
  [-1, 1].forEach((sx) => {
    part(g, 'box', M.lightFront, 1.0, 0.4, 0.1, sx * w * 0.32, 1.6, d / 2, { shadow: false });
    part(g, 'box', M.lightRear, 1.0, 0.35, 0.1, sx * w * 0.32, 1.6, -d / 2, { shadow: false });
  });
  return g;
}

const FURNITURE_FACTORIES = {
  bed: (M, it) => createBed(M, it.w, it.d, it.variant),
  bedside: (M, it) => createBedsideTable(M, it.w, it.d),
  wardrobe: (M, it) => createWardrobe(M, it.w, it.d),
  sofa: (M, it) => createSofa(M, it.w, it.d, it.seats || 2),
  armchair: (M, it) => createSofa(M, it.w, it.d, 1),
  coffeeTable: (M, it) => createCoffeeTable(M, it.w, it.d),
  sideTable: (M, it) => createCoffeeTable(M, it.w, it.d, 1.9),
  tv: (M, it) => createTVUnit(M, it.w, it.d),
  rug: (M, it) => createRug(M, it.w, it.d),
  cabinet: (M, it) => createKitchenCabinet(M, it.w, it.d, it.variant),
  fridge: (M, it) => createRefrigerator(M, it.w, it.d),
  vanity: (M, it) => createSink(M, it.w, it.d),
  toilet: (M, it) => createToilet(M, it.w, it.d),
  shower: (M, it) => createShower(M, it.w, it.d),
  shelf: (M, it) => createShelf(M, it.w, it.d),
  plant: (M, it) => createPlant(M, it.w),
  tree: (M) => createTree(M),
  car: (M, it) => createCar(M, it.w, it.d)
};

// World rotation so the item's local front (+Z) faces into the room.
// Plan facing (fx, fy) becomes world (fx, -fy) because worldZ = -y.
function facingRotation(side) {
  const f = SIDE_FACING[side];
  return Math.atan2(f.x, -f.y);
}

export function buildFurniture(M) {
  const group = new THREE.Group();
  const items = getFurniture();
  const shrubs = items.filter((i) => i.kind === 'shrub');
  const stones = items.filter((i) => i.kind === 'stone');
  items.forEach((item) => {
    const factory = FURNITURE_FACTORIES[item.kind];
    if (!factory) return;
    const obj = factory(M, item);
    obj.position.set(item.cx, 0.02, worldZ(item.cy));
    obj.rotation.y = facingRotation(item.side);
    group.add(obj);
    if (!NON_COLLIDING.has(item.kind)) {
      // Collision box: the furniture footprint, slightly shrunk (trees: trunk only).
      const shrink = item.kind === 'tree' ? 1 : 0.15;
      const r = item.rect;
      three.furnitureColliders.push({ minX: r.x0 + shrink, maxX: r.x1 - shrink, minZ: worldZ(r.y1) + shrink, maxZ: worldZ(r.y0) - shrink });
    }
  });
  // Repeated small objects use InstancedMesh: one draw call for all shrubs, one for all stones.
  const dummy = new THREE.Object3D();
  if (shrubs.length) {
    const inst = new THREE.InstancedMesh(UNIT.sphere, M.leaf, shrubs.length);
    shrubs.forEach((it, i) => {
      const size = 1.3 + ((i * 7) % 5) * 0.08;
      dummy.position.set(it.cx, size * 0.42, worldZ(it.cy));
      dummy.scale.set(size, size * 0.85, size);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = three.shadowsOn;
    group.add(inst);
  }
  if (stones.length) {
    const inst = new THREE.InstancedMesh(UNIT.cylinder, M.stone, stones.length);
    stones.forEach((it, i) => {
      dummy.position.set(it.cx, 0.07, worldZ(it.cy));
      dummy.scale.set(it.w, 0.08, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.receiveShadow = three.shadowsOn;
    group.add(inst);
  }
  return group;
}
