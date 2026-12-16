/* Three.js loading, scene setup and the single render loop. */

import { ORBIT_FOV, POINTER_SPEED } from '../config';
import { clamp } from '../util';
import { state } from '../state';
import { dom } from '../ui/dom';
import { onScenePointerUp } from './view';
import { onPointerLock, exitWalkMode, updateWalk } from './walk';
import { setupVR } from './vr';

export let THREE = null;
let OrbitControlsClass = null;
let PointerLockControlsClass = null;
export let VRButtonModule = null;
export let UNIT = null; // shared unit geometries, created once and never disposed

export const three = {
  ready: false,
  failed: false,
  loading: null,
  renderer: null,
  scene: null,
  camera: null,
  orbit: null,
  pointer: null,
  sun: null,
  hemi: null,
  houseGroup: null,
  clock: null,
  raycaster: null,
  builtVersion: -1,
  shadowsOn: true,
  // Rebuilt for every house:
  colliders: [],
  furnitureColliders: [],
  floorMeshes: [],
  wallMeshes: [],
  headerMeshes: [],
  skirtings: [],
  doorDetails: null,
  wallMounted: [],
  labelsGroup: null,
  furnitureGroup: null,
  highlight: null,
  // Interaction state:
  walkMode: false,
  savedView: null,
  keys: { forward: false, back: false, left: false, right: false },
  walkStart: null,
  lastWalkRoom: '',
  tween: null,
  tour: null,
  pointerDown: null
};

// Per-build resources that must be disposed when the house is rebuilt.
export const buildRes = { geometries: [], materials: [], textures: [] };

export const pointerLockSupported = 'exitPointerLock' in document && !window.matchMedia('(pointer: coarse)').matches;

export async function initialize3D() {
  if (three.ready) return true;
  if (three.failed) return false;
  if (three.loading) return three.loading;
  three.loading = (async () => {
    try {
      THREE = await import('three');
      ({ OrbitControls: OrbitControlsClass } = await import('three/addons/controls/OrbitControls.js'));
      ({ PointerLockControls: PointerLockControlsClass } = await import('three/addons/controls/PointerLockControls.js'));
      try { VRButtonModule = await import('three/addons/webxr/VRButton.js'); } catch (err) { VRButtonModule = null; }
      setupScene();
      three.ready = true;
      return true;
    } catch (err) {
      three.failed = true;
      dom.threeMessage.textContent = 'The 3D viewer could not be loaded (its files did not download, or WebGL is unavailable). The 2D plan, room schedule and exports still work. Check your connection and reload to try again.';
      dom.threeMessage.hidden = false;
      [dom.tabWalk, dom.tourBtn, dom.resetViewBtn].forEach((b) => { b.disabled = true; });
      return false;
    }
  })();
  return three.loading;
}

export function qualitySettings() {
  const dpr = window.devicePixelRatio || 1;
  return {
    performance: { pixelRatio: 1, shadows: false, shadowMap: 1024 },
    standard: { pixelRatio: Math.min(dpr, 1.5), shadows: true, shadowMap: 1024 },
    high: { pixelRatio: Math.min(dpr, 2), shadows: true, shadowMap: 2048 }
  }[state.view.quality];
}

function setupScene() {
  const container = dom.threeContainer;
  const width = container.clientWidth || 800;
  const height = container.clientHeight || 500;
  const q = qualitySettings();

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(q.pixelRatio);
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // gentle, film-like highlights
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eef0eb');

  const camera = new THREE.PerspectiveCamera(ORBIT_FOV, width / height, 0.3, 2000);

  const hemi = new THREE.HemisphereLight('#fdfbf5', '#c3c7b4', 1.25);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight('#ffffff', 0.25)); // lifts dark corners inside rooms
  const sun = new THREE.DirectionalLight('#fff4e2', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  // Neutral ground around the plot; fog fades it softly into the background.
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48), new THREE.MeshStandardMaterial({ color: '#dfe4d7', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.52;
  ground.receiveShadow = true;
  scene.add(ground);

  const orbit = new OrbitControlsClass(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.screenSpacePanning = true;
  orbit.maxPolarAngle = Math.PI / 2 - 0.05; // stay above the ground
  orbit.autoRotateSpeed = 0.6;

  const pointer = new PointerLockControlsClass(camera, renderer.domElement);
  pointer.pointerSpeed = POINTER_SPEED;
  pointer.addEventListener('lock', onPointerLock);
  pointer.addEventListener('unlock', exitWalkMode);

  const houseGroup = new THREE.Group();
  scene.add(houseGroup);

  UNIT = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
    cone: new THREE.CylinderGeometry(0.3, 0.5, 1, 20),
    sphere: new THREE.SphereGeometry(0.5, 18, 12),
    plane: new THREE.PlaneGeometry(1, 1)
  };

  Object.assign(three, { renderer, scene, camera, orbit, pointer, sun, hemi, houseGroup, clock: new THREE.Clock(), raycaster: new THREE.Raycaster() });

  // Room selection: only a click (small movement, short press) selects — dragging orbits.
  renderer.domElement.addEventListener('pointerdown', (e) => { three.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', onScenePointerUp);

  // Three.js restores the scene by itself; tell the user what is happening meanwhile.
  renderer.domElement.addEventListener('webglcontextlost', () => {
    dom.threeMessage.textContent = 'The graphics card stopped the 3D view. It normally returns by itself in a few seconds. If it does not, reload the page. The 2D plan still works.';
    dom.threeMessage.hidden = false;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => { dom.threeMessage.hidden = true; });

  new ResizeObserver(resize3D).observe(container);
  renderer.setAnimationLoop(animate); // ONE loop for the app lifetime (also drives WebXR)
  setupVR();
}

export function resize3D() {
  if (!three.renderer) return;
  const w = dom.threeContainer.clientWidth;
  const h = dom.threeContainer.clientHeight;
  if (w < 10 || h < 10) return;
  three.renderer.setSize(w, h);
  three.camera.aspect = w / h;
  three.camera.updateProjectionMatrix();
}

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function animate() {
  const dt = Math.min(three.clock.getDelta(), 0.1); // clamp big gaps (e.g. after switching tabs)
  const presenting = three.renderer.xr.isPresenting;
  if (!presenting && state.activeTab !== '3d') return; // skip work while the 3D view is hidden
  if (three.walkMode) {
    updateWalk(dt);
  } else if (!presenting) {
    if (three.tween) {
      const tw = three.tween;
      const t = clamp((performance.now() - tw.start) / tw.duration, 0, 1);
      const e = easeInOut(t);
      three.camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      three.orbit.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
      if (t >= 1) three.tween = null;
    }
    three.orbit.update();
  }
  three.renderer.render(three.scene, three.camera);
}
