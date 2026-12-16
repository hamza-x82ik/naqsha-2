/* Themes, procedural textures and materials. */

import { ROOM_TYPES } from '../model/types';
import { ROOM_COLORS } from '../config';
import { THREE, buildRes } from './runtime';

export const TEX_FT = 4; // one texture tile covers 4 × 4 ft of floor

const THEMES = {
  modern: {
    label: 'Modern Pakistani', wall: '#f2e9d8', wallTop: '#6d655c', skirting: '#8b6b4a', frame: '#9b7b58',
    wood: '#a97c52', woodDark: '#6f4f33', fabric: '#cbbca3', accent: '#6f8f7d', cushion: '#ece2cc', blanket: '#a9b9a7',
    rug: '#b98d6a', counter: '#e9e4da', cabinet: '#d6c9b1', car: '#9aa6b2', boundary: '#c4b49a',
    floorWood: ['#b58b60', '#a37a51'], tileLight: ['#e7dfcf', '#d5cab6'], tileCream: ['#efe5d0', '#ddd0b4'],
    tileCool: ['#d4d8d6', '#bfc5c2'], tileKitchen: ['#e5dfd2', '#c9c1b0']
  },
  minimal: {
    label: 'Minimal', wall: '#fbfaf7', wallTop: '#7b7f7c', skirting: '#d8d4cc', frame: '#d9d2c4',
    wood: '#d4b994', woodDark: '#b39672', fabric: '#b9bcbd', accent: '#8f9699', cushion: '#e7e8e6', blanket: '#cfd3d4',
    rug: '#d9d4c9', counter: '#f3f2ee', cabinet: '#f0eee9', car: '#e6e6e3', boundary: '#d8d2c6',
    floorWood: ['#dcc6a5', '#cdb48f'], tileLight: ['#f1efe9', '#e2ded5'], tileCream: ['#f2eee4', '#e3dccd'],
    tileCool: ['#e3e6e5', '#d0d5d3'], tileKitchen: ['#eeece6', '#dad6cc']
  },
  premium: {
    label: 'Premium', wall: '#ede3d2', wallTop: '#4b4540', skirting: '#4a3626', frame: '#5a4231',
    wood: '#6b4a32', woodDark: '#43301f', fabric: '#c8b79c', accent: '#3d3f40', cushion: '#e1d3b8', blanket: '#8a7a64',
    rug: '#8c7258', counter: '#d9d0c0', cabinet: '#5d4636', car: '#3a3f44', boundary: '#a79478',
    floorWood: ['#7d5a3f', '#694a33'], tileLight: ['#d8ccb8', '#c4b69e'], tileCream: ['#e2d6c0', '#cdbfa4'],
    tileCool: ['#c5c3bd', '#adaaa2'], tileKitchen: ['#d3c9b6', '#b8ac96']
  }
};

// Which procedural finish each room type gets (pattern + theme colour key).
const FLOOR_FINISH = {
  bedroom: ['wood', 'floorWood'],
  lounge: ['wood', 'floorWood'],
  drawing: ['tile', 'tileCream', 2],
  kitchen: ['tile', 'tileKitchen', 1],
  bathroom: ['tile', 'tileCool', 1],
  corridor: ['tile', 'tileLight', 2],
  store: ['tile', 'tileLight', 2],
  other: ['tile', 'tileLight', 2],
  carporch: ['pavers', null],
  lawn: ['grass', null]
};

const textureCache = new Map();

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function shade(hex, amount) {
  return '#' + new THREE.Color(hex).offsetHSL(0, 0, amount).getHexString();
}

function cachedCanvasTexture(key, size, draw) {
  if (textureCache.has(key)) return textureCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size, seededRandom(key.length * 7919 + size));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(key, texture);
  return texture;
}

// Wood planks: 0.5 ft wide boards with staggered joints and faint grain.
function drawWood(g, size, rnd, [c1, c2]) {
  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const base = rnd() < 0.5 ? c1 : c2;
    let x = -rnd() * size * 0.5;
    while (x < size) {
      const len = size * (0.35 + rnd() * 0.4);
      g.fillStyle = shade(base, (rnd() - 0.5) * 0.06);
      g.fillRect(x, r * rh, len, rh);
      g.strokeStyle = 'rgba(0,0,0,0.05)';
      for (let k = 0; k < 3; k++) { g.beginPath(); const gy = r * rh + rnd() * rh; g.moveTo(x, gy); g.lineTo(x + len, gy + (rnd() - 0.5) * 3); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(x, r * rh, 1.5, rh);
      x += len;
    }
    g.fillStyle = 'rgba(0,0,0,0.16)';
    g.fillRect(0, r * rh, size, 1.5);
  }
}

// Square tiles with grout; `tileFt` is the tile size in feet.
function drawTiles(g, size, rnd, [c1, grout], tileFt) {
  g.fillStyle = grout;
  g.fillRect(0, 0, size, size);
  const n = TEX_FT / tileFt;
  const ts = size / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    g.fillStyle = shade(c1, (rnd() - 0.5) * 0.04);
    g.fillRect(i * ts + 1.5, j * ts + 1.5, ts - 3, ts - 3);
  }
}

function drawPavers(g, size, rnd) {
  g.fillStyle = '#9d988f';
  g.fillRect(0, 0, size, size);
  const rows = 4, rh = size / rows, bw = size / 2;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw / 2;
    for (let x = -bw; x < size + bw; x += bw) {
      g.fillStyle = shade('#bdb6aa', (rnd() - 0.5) * 0.08);
      g.fillRect(x + off + 1.5, r * rh + 1.5, bw - 3, rh - 3);
    }
  }
}

function drawGrass(g, size, rnd) {
  g.fillStyle = '#7fa564';
  g.fillRect(0, 0, size, size);
  const greens = ['#6f9757', '#8db46f', '#79a05d', '#96bb78', '#668e4f'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = greens[Math.floor(rnd() * greens.length)];
    g.fillRect(rnd() * size, rnd() * size, 1.5, 2 + rnd() * 3);
  }
}

function drawConcrete(g, size, rnd) {
  g.fillStyle = '#d9d5cc';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)';
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
}

function floorTexture(type, themeKey) {
  const [pattern, colorKey, tileFt] = FLOOR_FINISH[type] || FLOOR_FINISH.other;
  const colors = colorKey ? THEMES[themeKey][colorKey] : null;
  const key = `${pattern}:${colorKey ? themeKey + ':' + colorKey : 'fixed'}:${tileFt || ''}`;
  return cachedCanvasTexture(key, 256, (g, size, rnd) => {
    if (pattern === 'wood') drawWood(g, size, rnd, colors);
    else if (pattern === 'tile') drawTiles(g, size, rnd, colors, tileFt);
    else if (pattern === 'pavers') drawPavers(g, size, rnd);
    else drawGrass(g, size, rnd);
  });
}

export function regMat(m) { buildRes.materials.push(m); return m; }
export function regGeo(g) { buildRes.geometries.push(g); return g; }

// All materials for one house build (disposed on the next rebuild; textures are cached).
export function createMaterials(themeKey) {
  const T = THEMES[themeKey];
  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => regMat(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const M = {
    wall: std(T.wall, 0.92), wallTop: std(T.wallTop, 0.9), skirting: std(T.skirting, 0.6), frame: std(T.frame, 0.55),
    wood: std(T.wood, 0.62), woodDark: std(T.woodDark, 0.6), fabric: std(T.fabric, 0.95), accent: std(T.accent, 0.95),
    cushion: std(T.cushion, 0.95), bedding: std('#f6f3ec', 0.95), blanket: std(T.blanket, 0.95), rug: std(T.rug, 1),
    metal: std('#c9cbcd', 0.35, 0.7), brass: std('#b08d57', 0.35, 0.8), counter: std(T.counter, 0.35), cabinet: std(T.cabinet, 0.6),
    appliance: std('#eceeee', 0.35, 0.2), black: std('#1f2326', 0.45), screen: std('#101316', 0.2, 0.1),
    ceramic: std('#fbfbf8', 0.22), glass: std('#cfe3ea', 0.1, 0, { transparent: true, opacity: 0.25, depthWrite: false }),
    mirror: std('#dfe7ea', 0.08, 0.9), leaf: std('#5f8a52', 0.9), leafLight: std('#78a463', 0.9), trunk: std('#6e5137', 0.9),
    pot: std('#b5714b', 0.8), stone: std('#cfc8ba', 0.95), carPaint: std(T.car, 0.32, 0.45), carGlass: std('#2c3a42', 0.15, 0.3),
    tyre: std('#1d1d1d', 0.9), lightFront: std('#fff8dc', 0.3, 0, { emissive: '#fff2c0', emissiveIntensity: 0.6 }),
    lightRear: std('#c0392b', 0.4, 0, { emissive: '#a02010', emissiveIntensity: 0.4 }), boundary: std(T.boundary, 0.9),
    platform: std('#ffffff', 0.95, 0, { map: cachedCanvasTexture('concrete', 256, drawConcrete) }),
    street: std('#5d6265', 0.95), curb: std('#d6d2c8', 0.9), lampshade: std('#f5ecd8', 0.9, 0, { emissive: '#f3d9a4', emissiveIntensity: 0.25 }),
    highlight: regMat(new THREE.MeshBasicMaterial({ color: '#2f855a', transparent: true, opacity: 0.25, depthWrite: false })),
    floors: {},
    coded: {}
  };
  ROOM_TYPES.forEach((type) => {
    M.floors[type] = std('#ffffff', type === 'bathroom' || type === 'kitchen' ? 0.45 : 0.8, 0, { map: floorTexture(type, themeKey) });
    M.coded[type] = std(ROOM_COLORS[type], 0.9);
  });
  // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z. A darker top gives a crisp "cut wall" look.
  M.wallFaces = [M.wall, M.wall, M.wallTop, M.wall, M.wall, M.wall];
  return M;
}
