/* =====================================================================
   Naqsha | نقشہ — AI-Powered Home Design for Everyone
   Main application logic (vanilla JavaScript ES module, no build step).

   AI concept only — not an architect-approved or structural design.

   COORDINATE CONVENTIONS (used everywhere in this file):
   - All measurements are in feet.
   - Plot origin (0,0) is the FRONT-LEFT corner of the plot.
   - x = 0 is the left boundary; x increases to the right.
   - y = 0 is the front (street-facing) boundary; y increases towards the back.
   - Door walls: N = front wall (room's min y), S = rear wall (max y),
                 W = left wall (min x), E = right wall (max x).
     These are local drawing directions, NOT real compass directions.
   - Door offset on N/S walls is measured from the wall's left end;
     on E/W walls it is measured from the wall's front end.
     The offset is where the opening STARTS (not its midpoint).
   - 2D canvas: street drawn at the bottom, so canvasY = top + (L - y) * scale.
   - Three.js: 1 world unit = 1 foot. JSON x -> world X, height -> world Y,
     JSON y -> world Z axis with a negative sign (worldZ = -y). The sign flip
     keeps the model un-mirrored: standing on the street looking at the house,
     the plot's left boundary (x = 0) appears on your left, like the 2D plan.
   ===================================================================== */


/* =====================================================================
   1. CONFIGURATION AND CONSTANTS
   ===================================================================== */

const PRIMARY_MODEL = 'gemini-flash-latest';
const FALLBACK_MODEL = 'gemini-2.5-flash';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// Gemini can take ~50 s for a full layout, so allow up to 2 minutes per request.
const API_TIMEOUT_MS = 120000;
const LIST_MODELS_TIMEOUT_MS = 20000;
const STORAGE_KEY = 'naqsha_gemini_api_key';
const MODEL_PREF_KEY = 'naqsha_preferred_model'; // not a secret: just a model name

const MIN_PLOT_FT = 10;
const MAX_PLOT_FT = 150;
const MAX_REQUIREMENT_CHARS = 1000;
const MAX_EDIT_CHARS = 300;
const MAX_ROOMS = 40;
const EPS = 0.01; // floating-point tolerance (feet) for overlap / touching checks

const WALL_HEIGHT = 10;
const WALL_THICKNESS = 0.75;
const DOOR_HEIGHT = 7;
const NOMINAL_DOOR_WIDTH = 3;
const BOUNDARY_WALL_HEIGHT = 3;
const BOUNDARY_WALL_THICKNESS = 0.5;
const STREET_DEPTH = 16;

const LOW_WALL_HEIGHT = 3.5; // dollhouse viewing height (display only; design height stays 10 ft)

const EYE_HEIGHT = 5.5;
const WALK_SPEED = 7;       // feet per second (comfortable walking pace indoors)
const PLAYER_RADIUS = 0.7;  // feet, used for wall and furniture collision
const ORBIT_FOV = 45;       // camera field of view for the 3D overview
const WALK_FOV = 70;        // wider view feels natural indoors
const POINTER_SPEED = 0.7;  // mouse-look sensitivity in the walkthrough

const FURNITURE_NOTE = 'Furniture and finishes are illustrative and can differ from actual construction.';

const ROOM_TYPES = ['bedroom', 'bathroom', 'kitchen', 'drawing', 'lounge', 'carporch', 'lawn', 'corridor', 'store', 'other'];
const OPEN_TYPES = new Set(['lawn', 'carporch']); // open-air spaces: no full-height walls

const ROOM_COLORS = {
  bedroom: '#9fbad8',
  bathroom: '#c5b8e0',
  kitchen: '#f1d78c',
  drawing: '#f2c183',
  lounge: '#dca48e',
  carporch: '#d5d5d1',
  lawn: '#a8c899',
  corridor: '#e8dec7',
  store: '#bfa48c',
  other: '#d9d3c5'
};

const TYPE_LABELS = {
  bedroom: 'Bedroom', bathroom: 'Bathroom', kitchen: 'Kitchen', drawing: 'Drawing room',
  lounge: 'Lounge', carporch: 'Car porch', lawn: 'Lawn', corridor: 'Corridor', store: 'Store', other: 'Other'
};

const DISCLAIMER = 'AI concept only — not an architect-approved or structural design.';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';

const EXAMPLES = {
  small: 'We are a small family. I want two bedrooms, two bathrooms, a kitchen, a TV lounge, a car porch and a small lawn at the front.',
  privacy: 'Mujhe privacy chahiye: drawing room samnay ho taake mehman ghar ke andar na aayein. 3 bedrooms, 2 bathrooms, kitchen, family lounge aur car porch.',
  budget: 'Budget kam hai. Simple ghar chahiye: 2 bedrooms, 1 bathroom, chota kitchen, TV lounge aur car porch. Lawn zaroori nahi.',
  urdu: 'مجھے دو بیڈ روم، دو باتھ روم، ایک کچن، ڈرائنگ روم، ٹی وی لاؤنج اور گاڑی کے لیے پورچ چاہیے۔'
};


/* =====================================================================
   2. APPLICATION STATE
   ===================================================================== */

const state = {
  apiKey: '',            // kept in memory; optionally persisted to localStorage
  workingModel: '',      // last Gemini model that answered successfully
  layout: null,          // the single validated layout (source of truth)
  validation: null,      // result of validateLayout() for the current layout
  source: null,          // 'sample' | 'ai' | 'ai-edit'
  modelUsed: '',
  previous: null,        // one-level undo snapshot for AI edits
  busy: false,           // prevents concurrent Gemini requests
  busyKind: '',          // 'generate' | 'edit'
  requestId: 0,          // increments per request; stale responses are ignored
  abortController: null, // lets the user cancel the running request
  genTimer: null,        // setInterval id for the elapsed-time display
  genStart: 0,
  genLabel: '',
  preferredModel: '',    // optional model chosen in Settings (falls back if unavailable)
  activeTab: '2d',
  layoutVersion: 0,      // increments whenever the layout changes (3D rebuild check)
  selectedRoom: -1,      // index into layout.rooms, or -1
  furniture: [],         // illustrative furniture placements (shared by 2D and 3D)
  furnitureVersion: -1,
  view: {                // display-only settings: they never change the layout
    furniture: true,
    labels: true,
    wallMode: 'low',     // 'full' | 'low' | 'floor' — default: furnished dollhouse
    theme: 'modern',
    quality: 'standard',
    colorCoded: false,
    autoRotate: false
  }
};


/* =====================================================================
   3. SAMPLE LAYOUT (hand-made, NOT AI-generated)
   Typical 5-marla plot, 25 x 45 ft. Rooms tile the whole plot with no
   overlaps: front row (y 0-15) porch + lawn; middle (y 15-29) lounge,
   kitchen, bathroom; back (y 29-45) bedrooms, bathroom, store around a
   central corridor (x 10-15). Total room area = 1125 sq ft = plot area.
   ===================================================================== */

const SAMPLE_LAYOUT = {
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    { "name": "Car Porch", "type": "carporch", "x_ft": 0, "y_ft": 0, "width_ft": 12, "length_ft": 15, "door": { "wall": "N", "offset_ft": 4 } },
    { "name": "Lawn", "type": "lawn", "x_ft": 12, "y_ft": 0, "width_ft": 13, "length_ft": 15, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "TV Lounge", "type": "lounge", "x_ft": 0, "y_ft": 15, "width_ft": 15, "length_ft": 14, "door": { "wall": "N", "offset_ft": 5 } },
    { "name": "Kitchen", "type": "kitchen", "x_ft": 15, "y_ft": 15, "width_ft": 10, "length_ft": 9, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Bathroom 2", "type": "bathroom", "x_ft": 15, "y_ft": 24, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } },
    { "name": "Corridor", "type": "corridor", "x_ft": 10, "y_ft": 29, "width_ft": 5, "length_ft": 16, "door": { "wall": "N", "offset_ft": 1 } },
    { "name": "Bedroom 1", "type": "bedroom", "x_ft": 0, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "E", "offset_ft": 3 } },
    { "name": "Bathroom 1", "type": "bathroom", "x_ft": 0, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "E", "offset_ft": 1 } },
    { "name": "Bedroom 2", "type": "bedroom", "x_ft": 15, "y_ft": 29, "width_ft": 10, "length_ft": 11, "door": { "wall": "W", "offset_ft": 3 } },
    { "name": "Store", "type": "store", "x_ft": 15, "y_ft": 40, "width_ft": 10, "length_ft": 5, "door": { "wall": "W", "offset_ft": 1 } }
  ],
  "notes": "Hand-made sample for a typical 25 x 45 ft (5 marla) plot: car porch and lawn at the front, lounge in the middle, two bedrooms with bathrooms at the back off a central corridor. Yeh sirf misaali naqsha hai, AI se nahi bana."
};
/* END SAMPLE_LAYOUT */


/* =====================================================================
   4. DOM REFERENCES
   ===================================================================== */

const $ = (id) => document.getElementById(id);

const dom = {
  appLayout: $('appLayout'),
  aiStatus: $('aiStatus'),
  settingsBtn: $('settingsBtn'),
  settingsLink: $('settingsLink'),
  sidebarToggleBtn: $('sidebarToggleBtn'),
  plotWidth: $('plotWidth'),
  plotLength: $('plotLength'),
  plotArea: $('plotArea'),
  plotError: $('plotError'),
  requirements: $('requirements'),
  charCount: $('charCount'),
  generateBtn: $('generateBtn'),
  sampleBtn: $('sampleBtn'),
  resetBtn: $('resetBtn'),
  genProgress: $('genProgress'),
  genTimer: $('genTimer'),
  cancelBtn: $('cancelBtn'),
  formMessage: $('formMessage'),
  diagBox: $('diagBox'),
  diagText: $('diagText'),
  editForm: $('editForm'),
  editInput: $('editInput'),
  editBtn: $('editBtn'),
  undoBtn: $('undoBtn'),
  editMessage: $('editMessage'),
  rateInput: $('rateInput'),
  costResult: $('costResult'),
  workspace: $('workspace'),
  tab2d: $('tab2d'),
  tab3d: $('tab3d'),
  tabWalk: $('tabWalk'),
  sourceBadge: $('sourceBadge'),
  furnitureBtn: $('furnitureBtn'),
  tools3d: $('tools3d'),
  labelsBtn: $('labelsBtn'),
  wallModeGroup: $('wallModeGroup'),
  tourBtn: $('tourBtn'),
  resetViewBtn: $('resetViewBtn'),
  viewOptions: $('viewOptions'),
  themeSelect: $('themeSelect'),
  qualitySelect: $('qualitySelect'),
  colorCodedToggle: $('colorCodedToggle'),
  autoRotateToggle: $('autoRotateToggle'),
  vrBtn: $('vrBtn'),
  vrNote: $('vrNote'),
  vrButtonHolder: $('vrButtonHolder'),
  downloadMenu: $('downloadMenu'),
  downloadPngBtn: $('downloadPngBtn'),
  downloadJsonBtn: $('downloadJsonBtn'),
  fullscreenBtn: $('fullscreenBtn'),
  view2d: $('view2d'),
  view3d: $('view3d'),
  planCanvas: $('planCanvas'),
  threeContainer: $('threeContainer'),
  threeMessage: $('threeMessage'),
  walkOverlay: $('walkOverlay'),
  walkStartBtn: $('walkStartBtn'),
  walkCancelBtn: $('walkCancelBtn'),
  walkHud: $('walkHud'),
  walkRoom: $('walkRoom'),
  tourBar: $('tourBar'),
  tourTitle: $('tourTitle'),
  tourText: $('tourText'),
  tourStep: $('tourStep'),
  tourPrevBtn: $('tourPrevBtn'),
  tourNextBtn: $('tourNextBtn'),
  tourPlayBtn: $('tourPlayBtn'),
  tourEndBtn: $('tourEndBtn'),
  roomInfo: $('roomInfo'),
  roomInfoName: $('roomInfoName'),
  roomInfoMeta: $('roomInfoMeta'),
  visitRoomBtn: $('visitRoomBtn'),
  closeRoomInfoBtn: $('closeRoomInfoBtn'),
  viewHint: $('viewHint'),
  statRooms: $('statRooms'),
  statPlot: $('statPlot'),
  statCovered: $('statCovered'),
  statOpen: $('statOpen'),
  statUnallocated: $('statUnallocated'),
  roomTableBody: $('roomTableBody'),
  validationDetails: $('validationDetails'),
  validationCount: $('validationCount'),
  validationSummary: $('validationSummary'),
  warningList: $('warningList'),
  notesText: $('notesText'),
  modelUsed: $('modelUsed'),
  settingsModal: $('settingsModal'),
  closeSettingsBtn: $('closeSettingsBtn'),
  apiKeyInput: $('apiKeyInput'),
  toggleKeyBtn: $('toggleKeyBtn'),
  rememberKey: $('rememberKey'),
  saveKeyBtn: $('saveKeyBtn'),
  testKeyBtn: $('testKeyBtn'),
  removeKeyBtn: $('removeKeyBtn'),
  keyMessage: $('keyMessage'),
  modelSelect: $('modelSelect'),
  findModelsBtn: $('findModelsBtn'),
  modelMessage: $('modelMessage')
};

// Small helpers used throughout.
const round2 = (n) => Math.round(n * 100) / 100;
const fmtFt = (n) => `${round2(n)} ft`;
const fmtArea = (n) => `${Math.round(n).toLocaleString('en-US')} sq ft`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function showMessage(el, text, kind = 'info') {
  el.textContent = text;
  el.className = `form-message msg-${kind}`;
}

function clearMessage(el) {
  el.textContent = '';
  el.className = 'form-message';
}


/* =====================================================================
   5. PLOT PRESETS AND FORM HANDLING
   ===================================================================== */

// Reads and validates the plot inputs. Never silently changes the user's values.
function readPlotInputs() {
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

function updatePlotArea() {
  const plot = readPlotInputs();
  if (plot.ok) {
    dom.plotArea.textContent = fmtArea(plot.width * plot.length);
    dom.plotError.textContent = '';
  } else {
    dom.plotArea.textContent = '—';
    dom.plotError.textContent = plot.message;
  }
  document.querySelectorAll('.preset').forEach((btn) => {
    const match = plot.ok && Number(btn.dataset.width) === plot.width && Number(btn.dataset.length) === plot.length;
    btn.classList.toggle('active', match);
    btn.setAttribute('aria-pressed', String(match));
  });
}

function setPlotInputs(width, length) {
  dom.plotWidth.value = width;
  dom.plotLength.value = length;
  updatePlotArea();
}

function updateCharCount() {
  dom.charCount.textContent = String(dom.requirements.value.length);
}

function resetInputs() {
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


/* =====================================================================
   6. API KEY SETTINGS
   The key lives in memory (state.apiKey). Only if "Remember on this
   device" is ticked is it written to localStorage. It is sent only to
   the Gemini API in the x-goog-api-key header, never in the URL, and is
   never logged, exported or shown in messages.
   ===================================================================== */

const STATUS = {
  keyRequired: ['API key required', 'warn'],
  keyConfigured: ['API key configured', 'neutral'],
  generating: ['Generating…', 'busy'],
  generated: ['AI layout generated', 'ok'],
  sample: ['Sample mode', 'sample'],
  cancelled: ['Generation cancelled', 'warn'],
  error: ['API error', 'error']
};

function setStatus(key) {
  const [text, cls] = STATUS[key];
  dom.aiStatus.textContent = text;
  dom.aiStatus.className = `status-pill status-${cls}`;
}

function setKeyStatus() {
  setStatus(state.apiKey ? 'keyConfigured' : 'keyRequired');
}

function loadStoredKey() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      state.apiKey = stored;
      dom.rememberKey.checked = true;
    }
    const model = localStorage.getItem(MODEL_PREF_KEY);
    if (model && /^[a-z0-9.\-]+$/i.test(model)) {
      state.preferredModel = model;
      addModelOption(model);
      dom.modelSelect.value = model;
    }
  } catch (err) {
    // localStorage can be blocked (privacy mode); the app still works in memory.
  }
}

function openSettings() {
  dom.apiKeyInput.value = '';
  dom.apiKeyInput.type = 'password';
  dom.toggleKeyBtn.textContent = 'Show';
  dom.toggleKeyBtn.setAttribute('aria-pressed', 'false');
  dom.apiKeyInput.placeholder = state.apiKey ? 'A key is configured (hidden). Paste a new one to replace it.' : 'Paste your key here';
  clearMessage(dom.keyMessage);
  dom.settingsModal.hidden = false;
  dom.apiKeyInput.focus();
}

function closeSettings() {
  dom.settingsModal.hidden = true;
  dom.apiKeyInput.value = '';
  dom.settingsBtn.focus();
}

function saveKey() {
  const typed = dom.apiKeyInput.value.trim();
  const key = typed || state.apiKey;
  if (!key) {
    showMessage(dom.keyMessage, 'Please paste a Gemini API key first.', 'error');
    return;
  }
  if (key.length < 20 || /\s/.test(key)) {
    showMessage(dom.keyMessage, 'That does not look like a complete API key. Copy it again from Google AI Studio.', 'error');
    return;
  }
  state.apiKey = key;
  state.workingModel = '';
  try {
    if (dom.rememberKey.checked) localStorage.setItem(STORAGE_KEY, key);
    else localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    showMessage(dom.keyMessage, 'Key saved for this session only (browser storage is unavailable).', 'info');
    setKeyStatus();
    return;
  }
  dom.apiKeyInput.value = '';
  dom.apiKeyInput.placeholder = 'A key is configured (hidden). Paste a new one to replace it.';
  showMessage(dom.keyMessage, dom.rememberKey.checked
    ? 'Key saved on this device. Not tested yet — use “Test key” or generate a design.'
    : 'Key kept in memory for this tab only. Not tested yet.', 'ok');
  setKeyStatus();
}

function removeKey() {
  state.apiKey = '';
  state.workingModel = '';
  dom.apiKeyInput.value = '';
  dom.rememberKey.checked = false;
  try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
  dom.apiKeyInput.placeholder = 'Paste your key here';
  showMessage(dom.keyMessage, 'Key removed from memory and this device.', 'ok');
  setKeyStatus();
}

// Lightweight check: lists one model. Proves the key is accepted, nothing more.
async function testKey() {
  const key = dom.apiKeyInput.value.trim() || state.apiKey;
  if (!key) { showMessage(dom.keyMessage, 'Paste a key first.', 'error'); return; }
  dom.testKeyBtn.disabled = true;
  showMessage(dom.keyMessage, 'Testing key with the Gemini API…', 'info');
  try {
    const r = await fetchJson(`${API_BASE}/models?pageSize=1`, { headers: { 'x-goog-api-key': key } }, LIST_MODELS_TIMEOUT_MS);
    if (r.ok) showMessage(dom.keyMessage, 'Key accepted by the Gemini API. Click “Save key” if you have not yet.', 'ok');
    else showMessage(dom.keyMessage, classifyHttpError(r.status, r.errorMessage, key).message, 'error');
  } catch (err) {
    showMessage(dom.keyMessage, sanitize(err.message, key), 'error');
  } finally {
    dom.testKeyBtn.disabled = false;
  }
}

function addModelOption(name) {
  if ([...dom.modelSelect.options].some((o) => o.value === name)) return;
  const opt = document.createElement('option');
  opt.value = name;
  opt.textContent = name;
  dom.modelSelect.appendChild(opt);
}

// Lists Flash models that this key can actually use with generateContent.
async function findModels() {
  if (!state.apiKey) { showMessage(dom.modelMessage, 'Save an API key first.', 'error'); return; }
  dom.findModelsBtn.disabled = true;
  showMessage(dom.modelMessage, 'Asking Gemini which models this key can use…', 'info');
  try {
    const r = await fetchJson(`${API_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': state.apiKey } }, LIST_MODELS_TIMEOUT_MS);
    if (!r.ok) { showMessage(dom.modelMessage, classifyHttpError(r.status, r.errorMessage).message, 'error'); return; }
    const names = flashModelsFrom(r.data);
    names.forEach(addModelOption);
    showMessage(dom.modelMessage, names.length
      ? `Found ${names.length} Flash model(s) for this key. Choosing one is optional — if it fails, Naqsha falls back to ${PRIMARY_MODEL} and ${FALLBACK_MODEL}.`
      : 'No Flash models were listed for this key. Automatic mode will still try the default models.', names.length ? 'ok' : 'info');
  } catch (err) {
    showMessage(dom.modelMessage, sanitize(err.message), 'error');
  } finally {
    dom.findModelsBtn.disabled = false;
  }
}

function flashModelsFrom(data) {
  return ((data && data.models) || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((n) => n.includes('flash') && !/(image|tts|audio|live|embedding|vision|thinking)/.test(n));
}

function onModelChange() {
  state.preferredModel = dom.modelSelect.value;
  state.workingModel = '';
  try {
    if (state.preferredModel) localStorage.setItem(MODEL_PREF_KEY, state.preferredModel);
    else localStorage.removeItem(MODEL_PREF_KEY);
  } catch (err) { /* ignore */ }
  showMessage(dom.modelMessage, state.preferredModel
    ? `Will try ${state.preferredModel} first, then the default models.`
    : `Automatic: ${PRIMARY_MODEL}, then ${FALLBACK_MODEL}.`, 'info');
}


/* =====================================================================
   7. GEMINI SYSTEM PROMPT AND JSON SCHEMA
   Gemini only produces the architectural layout (a few rooms). All
   furniture, materials and decoration are generated locally in
   JavaScript — this keeps responses short, fast and reliable.
   ===================================================================== */

const SYSTEM_PROMPT = `You are a residential concept-layout generator for affordable single-storey Pakistani homes. Convert the user's description (English, Urdu or Roman Urdu) into a simple rectangular room layout in feet. Return only JSON matching the supplied schema.

COORDINATES (feet): origin (0,0) = FRONT-LEFT plot corner. x grows to the right (0..plot.width_ft). y grows from the FRONT street boundary (y = 0) towards the back (0..plot.length_ft). A room covers x_ft..x_ft+width_ft and y_ft..y_ft+length_ft.
DOORS: wall "N" = front wall (room's min y), "S" = rear wall (max y), "W" = left wall (min x), "E" = right wall (max x). door.offset_ft is where a 3 ft opening STARTS, measured from the left end of N/S walls or the front end of E/W walls; offset_ft + 3 must not exceed that wall's length.

RULES:
- The plot dimensions are fixed and must exactly match the user request. Single storey only.
- All rooms have positive size, lie inside the plot and must not overlap (touching edges is fine). Use whole or half-foot values and practical proportions.
- Prioritize requested bedrooms, bathrooms, kitchen, lounge and circulation for the available area. If everything cannot fit reasonably, keep the core rooms and explain the compromise in notes; do not force unrealistic rooms.
- Car porch and lawn are open spaces placed at the front (y_ft = 0) where possible.
- Corridors are circulation, at least 3.5 ft wide. Every door must open onto a neighbouring corridor, lounge, open space or the street — never into a side/rear boundary, empty unallocated space or a solid wall. Prefer aligned shared-wall openings.
- Allowed types: bedroom, bathroom, kitchen, drawing, lounge, carporch, lawn, corridor, store, other.
- Do not claim compliance with building regulations, structural, ventilation or accessibility standards.
- notes: 2-4 short sentences in English and Roman Urdu stating compromises or missing rooms.

EXAMPLE (format and geometry only), plot 20 x 30:
{"plot":{"width_ft":20,"length_ft":30},"rooms":[
{"name":"Car Porch","type":"carporch","x_ft":0,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lawn","type":"lawn","x_ft":10,"y_ft":0,"width_ft":10,"length_ft":12,"door":{"wall":"N","offset_ft":3}},
{"name":"Lounge","type":"lounge","x_ft":0,"y_ft":12,"width_ft":20,"length_ft":8,"door":{"wall":"N","offset_ft":4}},
{"name":"Bedroom","type":"bedroom","x_ft":0,"y_ft":20,"width_ft":12,"length_ft":10,"door":{"wall":"N","offset_ft":4}},
{"name":"Bathroom","type":"bathroom","x_ft":12,"y_ft":20,"width_ft":8,"length_ft":10,"door":{"wall":"N","offset_ft":2}}],
"notes":"Compact illustrative layout without a kitchen. Chota misaali naqsha hai; kitchen shamil nahi."}`;

// Gemini responseSchema (OpenAPI subset). Mirrors the shared layout format exactly.
const LAYOUT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    plot: {
      type: 'OBJECT',
      properties: { width_ft: { type: 'NUMBER' }, length_ft: { type: 'NUMBER' } },
      required: ['width_ft', 'length_ft']
    },
    rooms: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          type: { type: 'STRING', enum: ROOM_TYPES },
          x_ft: { type: 'NUMBER' },
          y_ft: { type: 'NUMBER' },
          width_ft: { type: 'NUMBER' },
          length_ft: { type: 'NUMBER' },
          door: {
            type: 'OBJECT',
            properties: {
              wall: { type: 'STRING', enum: ['N', 'S', 'E', 'W'] },
              offset_ft: { type: 'NUMBER' }
            },
            required: ['wall', 'offset_ft']
          }
        },
        required: ['name', 'type', 'x_ft', 'y_ft', 'width_ft', 'length_ft', 'door']
      }
    },
    notes: { type: 'STRING' }
  },
  required: ['plot', 'rooms', 'notes']
};

function buildGeneratePrompt(plot, requirements) {
  return `Plot (fixed — do not change): width_ft = ${plot.width}, length_ft = ${plot.length}. The street / front is at y = 0.

User requirements:
"""
${requirements}
"""

Return the complete layout JSON for this plot.`;
}

function buildEditPrompt(plot, layout, request) {
  return `CURRENT layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft}:
${JSON.stringify(layout)}

Requested change (English, Urdu or Roman Urdu):
"""
${request}
"""

Return the COMPLETE updated layout JSON (all rooms). Keep the plot size. Keep unaffected rooms in place where possible. No overlaps; all rooms inside the plot. Explain compromises in notes.`;
}

function buildRepairPrompt(plot, layout, issues) {
  return `This layout JSON for a fixed plot of width_ft = ${plot.width_ft}, length_ft = ${plot.length_ft} has geometry problems:
${JSON.stringify(layout)}

Problems found by the validator:
${issues.map((i) => `- ${i}`).join('\n')}

Fix them and return the COMPLETE corrected layout JSON. Rooms must not overlap (touching is fine) and must stay inside the plot. Keep the same rooms where possible.`;
}


/* =====================================================================
   8. GEMINI REST API, GENERATION TIMER AND CANCELLATION
   ===================================================================== */

function apiError(kind, message, extra = {}) {
  const err = new Error(message);
  err.kind = kind;
  Object.assign(err, extra);
  return err;
}

// Removes the API key from any text before it can be displayed.
function sanitize(text, key = state.apiKey) {
  let out = String(text || '');
  if (key) out = out.split(key).join('[hidden]');
  return out;
}

/**
 * fetchJson(url, options, timeoutMs, signal)
 * One HTTP request with a timeout (AbortController) and an optional
 * external cancel signal. The response body is read INSIDE the timeout
 * window, so a slow body cannot hang forever.
 * Returns { ok, status, data, errorMessage }.
 */
async function fetchJson(url, options = {}, timeoutMs = API_TIMEOUT_MS, signal = null) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forwardAbort);
  }
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
    if (res.ok && data === null) throw apiError('format', 'Gemini returned an unreadable response. Please try again.', { diag: `HTTP ${res.status}, body was not JSON` });
    const errorMessage = (!res.ok && data && data.error && data.error.message) || res.statusText || '';
    return { ok: res.ok, status: res.status, data, errorMessage };
  } catch (err) {
    if (err.kind) throw err;
    if (err.name === 'AbortError') {
      if (timedOut) {
        throw apiError('timeout', `The AI took too long to respond (over ${Math.round(timeoutMs / 1000)} seconds). Your previous design has been preserved. Try again or load the sample.`);
      }
      throw apiError('cancelled', 'Generation cancelled. Your previous design has been preserved.');
    }
    throw apiError('network', 'Could not reach the Gemini API. Check your internet connection and try again. Your previous design has been preserved.');
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', forwardAbort);
  }
}

// Maps an HTTP error to a user-friendly error with retry / fallback hints.
function classifyHttpError(status, message, key = state.apiKey) {
  const m = String(message || '').toLowerCase();
  const diag = `HTTP ${status}: ${sanitize(message, key).slice(0, 300)}`;
  if (status === 400 && (m.includes('api key not valid') || m.includes('api_key_invalid') || m.includes('api key expired') || m.includes('api key not found'))) {
    return apiError('auth', 'Gemini rejected the API key (invalid or expired). Open Settings and check or replace the key.', { diag });
  }
  if (status === 401 || status === 403) {
    return apiError('permission', 'Gemini refused this key. It may be restricted, disabled or expired, or the Generative Language API is not enabled for it.', { diag });
  }
  if (status === 404) {
    return apiError('model', 'The selected Gemini model is not available for this API key.', { modelUnavailable: true, diag });
  }
  if (status === 400 && m.includes('thinking')) {
    return apiError('thinking', 'This model does not accept the thinking setting.', { thinkingUnsupported: true, diag });
  }
  if (status === 400 && m.includes('model') && (m.includes('not found') || m.includes('not supported') || m.includes('unsupported') || m.includes('not available'))) {
    return apiError('model', 'The selected Gemini model is not supported for this request.', { modelUnavailable: true, diag });
  }
  if (status === 400 && (m.includes('schema') || m.includes('unknown name') || m.includes('invalid json payload'))) {
    return apiError('schema', 'Gemini did not accept the structured-output schema.', { schemaUnsupported: true, diag });
  }
  if (status === 429) {
    return apiError('rate', 'Gemini rate limit or quota reached. Wait a minute and try again, or load the sample.', { retryable: true, diag });
  }
  if (status >= 500) {
    return apiError('server', 'Gemini is having a temporary problem. Please try again shortly.', { retryable: true, diag });
  }
  return apiError('api', 'Gemini returned an error. See technical details below.', { diag });
}

// Low thinking for fast, structured output — only for model families known to accept it.
// Aliases such as gemini-flash-latest keep Gemini's default (that is the setup that works today).
function thinkingConfigFor(model) {
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  if (/^gemini-3/.test(model) && model.includes('flash')) return { thinkingLevel: 'low' };
  return null;
}

function buildRequestBody(userText, useSchema, thinking) {
  const generationConfig = {
    temperature: 0.3,
    maxOutputTokens: 16384,
    responseMimeType: 'application/json'
  };
  if (useSchema) generationConfig.responseSchema = LAYOUT_SCHEMA;
  if (thinking) generationConfig.thinkingConfig = thinking;
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: userText }] }],
    generationConfig
  };
}

// Pulls the JSON layout out of a generateContent response, handling all failure shapes.
function extractLayoutJson(data) {
  if (!data || typeof data !== 'object') throw apiError('format', 'Gemini returned an unexpected response format.');
  if (data.promptFeedback && data.promptFeedback.blockReason) {
    throw apiError('blocked', 'Gemini blocked this request. Try rephrasing your requirements.', { diag: `blockReason: ${data.promptFeedback.blockReason}` });
  }
  const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate) throw apiError('empty', 'Gemini returned an empty response. Please try again.');
  if (['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'RECITATION'].includes(candidate.finishReason)) {
    throw apiError('blocked', 'Gemini stopped the response. Try rephrasing your requirements.', { diag: `finishReason: ${candidate.finishReason}` });
  }
  const parts = (candidate.content && Array.isArray(candidate.content.parts)) ? candidate.content.parts : [];
  let text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  if (candidate.finishReason === 'MAX_TOKENS') {
    throw apiError('truncated', 'The AI’s answer was cut off (too long). Try fewer rooms or simpler requirements.', { diag: 'finishReason: MAX_TOKENS' });
  }
  if (!text) throw apiError('empty', 'Gemini returned no layout. Please try again.');
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last <= first) throw apiError('json', 'The AI’s answer was not valid JSON. Please try again.');
  try {
    return JSON.parse(text.slice(first, last + 1));
  } catch (err) {
    throw apiError('json', 'The AI’s answer was not valid JSON (it may be incomplete). Please try again.');
  }
}

function throwIfCancelled(signal) {
  if (signal && signal.aborted) throw apiError('cancelled', 'Generation cancelled. Your previous design has been preserved.');
}

// One model, with limited retries for temporary errors only.
async function requestModel(model, userText, signal) {
  const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
  let useSchema = true;
  let thinking = thinkingConfigFor(model);
  let retried = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    throwIfCancelled(signal);
    const r = await fetchJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey },
      body: JSON.stringify(buildRequestBody(userText, useSchema, thinking))
    }, API_TIMEOUT_MS, signal);
    if (r.ok) return extractLayoutJson(r.data);
    const err = classifyHttpError(r.status, r.errorMessage);
    err.diag = `${model} · ${err.diag}`;
    if (err.thinkingUnsupported && thinking) { thinking = null; continue; }   // retry without thinking setting
    if (err.schemaUnsupported && useSchema) { useSchema = false; continue; }  // retry without schema
    if (err.retryable && !retried) { retried = true; await sleep(2500); continue; } // one retry
    throw err; // auth / permission / model errors are never retried here
  }
  throw apiError('api', 'Gemini request failed after retries.');
}

// If both requested models are unavailable, look for another Flash model on this key.
async function discoverFlashModel(alreadyTried, signal) {
  try {
    const r = await fetchJson(`${API_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': state.apiKey } }, LIST_MODELS_TIMEOUT_MS, signal);
    if (!r.ok) return null;
    const names = flashModelsFrom(r.data).filter((n) => !alreadyTried.includes(n));
    const score = (n) => (/(preview|exp)/.test(n) ? 2 : 0) + (n.includes('lite') ? 1 : 0);
    names.sort((a, b) => score(a) - score(b));
    return names[0] || null;
  } catch (err) {
    if (err.kind === 'cancelled') throw err;
    return null;
  }
}

// Calls Gemini with model fallback. Returns { layout, model }.
async function callGemini(userText, signal) {
  const candidates = [...new Set([state.preferredModel, state.workingModel, PRIMARY_MODEL, FALLBACK_MODEL].filter(Boolean))];
  let lastError = null;
  for (const model of candidates) {
    try {
      const layout = await requestModel(model, userText, signal);
      state.workingModel = model;
      return { layout, model };
    } catch (err) {
      lastError = err;
      if (!err.modelUnavailable) throw err;
    }
  }
  const discovered = await discoverFlashModel(candidates, signal);
  if (discovered) {
    const layout = await requestModel(discovered, userText, signal);
    state.workingModel = discovered;
    return { layout, model: discovered };
  }
  throw lastError || apiError('model', 'No compatible Gemini Flash model is available for this key.');
}

// ---------- Generation timer, busy state and cancellation ----------

function setBusy(busy) {
  state.busy = busy;
  dom.generateBtn.disabled = busy;
  dom.sampleBtn.disabled = busy;
  dom.editBtn.disabled = busy;
  dom.undoBtn.disabled = busy || !state.previous;
}

function updateTimerText() {
  const seconds = Math.floor((performance.now() - state.genStart) / 1000);
  dom.genTimer.textContent = `${state.genLabel} ${seconds}s`;
}

function setGenerationLabel(label) {
  state.genLabel = label;
  updateTimerText();
}

function stopGenerationTimer() {
  clearInterval(state.genTimer);
  state.genTimer = null;
  dom.genProgress.hidden = true;
}

// Starts a cancellable request. Returns { id, signal } or null if one is already running.
function beginRequest(label, kind) {
  if (state.busy) return null;
  const id = ++state.requestId;
  state.abortController = new AbortController();
  state.busyKind = kind;
  setBusy(true);
  setStatus('generating');
  state.genStart = performance.now();
  state.genLabel = label;
  dom.genProgress.hidden = false;
  updateTimerText();
  clearInterval(state.genTimer);
  state.genTimer = setInterval(updateTimerText, 1000); // genuine elapsed time, no fake percentages
  dom.diagBox.hidden = true;
  return { id, signal: state.abortController.signal };
}

// True only while this request is still the latest one (not cancelled or replaced).
function isCurrent(id) {
  return id === state.requestId && state.busy;
}

function endRequest(id) {
  if (id !== state.requestId) return; // a newer request (or a cancel) already cleaned up
  stopGenerationTimer();
  state.abortController = null;
  setBusy(false);
}

function cancelGeneration() {
  if (!state.busy) return;
  if (state.abortController) state.abortController.abort();
  state.requestId += 1; // any late response from the cancelled request is now ignored
  stopGenerationTimer();
  state.abortController = null;
  setBusy(false);
  setStatus('cancelled');
  const el = state.busyKind === 'edit' ? dom.editMessage : dom.formMessage;
  showMessage(el, 'Generation cancelled. Your previous design has been preserved.', 'info');
}

function showError(el, err) {
  showMessage(el, sanitize(err.message), 'error');
  if (err.diag || err.kind) {
    dom.diagText.textContent = sanitize(`Type: ${err.kind || 'error'}\n${err.diag || err.message}`);
    dom.diagBox.hidden = false;
  }
}

// Main "Generate Design" flow.
async function generateLayout() {
  if (state.busy) return;
  clearMessage(dom.formMessage);
  const plot = readPlotInputs();
  if (!plot.ok) {
    showMessage(dom.formMessage, plot.message, 'error');
    dom.plotWidth.focus();
    return;
  }
  const requirements = dom.requirements.value.trim();
  if (!requirements) {
    showMessage(dom.formMessage, 'Please describe the home you want (or tap an example).', 'error');
    dom.requirements.focus();
    return;
  }
  if (requirements.length > MAX_REQUIREMENT_CHARS) {
    showMessage(dom.formMessage, `Please keep requirements under ${MAX_REQUIREMENT_CHARS} characters.`, 'error');
    return;
  }
  if (!state.apiKey) {
    setStatus('keyRequired');
    showMessage(dom.formMessage, 'A Gemini API key is needed for AI generation. Add one in Settings, or load the sample.', 'error');
    return;
  }

  const req = beginRequest('Creating your home layout…', 'generate');
  if (!req) return;
  showMessage(dom.formMessage, 'Your plot size and requirements were sent to Google Gemini. Complex layouts can take up to 2 minutes.', 'info');
  try {
    const plotObj = { width_ft: plot.width, length_ft: plot.length };
    const { layout: raw, model } = await callGemini(buildGeneratePrompt(plot, requirements), req.signal);
    if (!isCurrent(req.id)) return; // cancelled while waiting
    let result = validateLayout(raw, plot);
    if (!result.renderable) {
      throw apiError('geometry', 'The AI layout could not be used because of geometry problems. Your previous design has been preserved.', { diag: result.errors.join('\n') });
    }

    let usedModel = model;
    let repairNote = '';
    if (result.overlaps.length) {
      // One disclosed repair request, sending the detected issues back to Gemini.
      setGenerationLabel('Rooms overlap — sending one extra repair request…');
      showMessage(dom.formMessage, 'Overlapping rooms found. Naqsha is making ONE extra request asking Gemini to repair them.', 'info');
      try {
        const repaired = await callGemini(buildRepairPrompt(plotObj, result.layout, result.errors), req.signal);
        if (!isCurrent(req.id)) return;
        const repairedResult = validateLayout(repaired.layout, plot);
        if (repairedResult.renderable && repairedResult.overlaps.length < result.overlaps.length) {
          result = repairedResult;
          usedModel = repaired.model;
          repairNote = repairedResult.overlaps.length ? ' The repair request reduced, but did not remove, the overlaps.' : ' The repair request fixed the overlaps.';
        } else {
          repairNote = ' The repair request did not fix the overlaps, so the original problems are shown.';
        }
      } catch (err) {
        if (!isCurrent(req.id) || err.kind === 'cancelled') return;
        repairNote = ' The repair request failed, so the original problems are shown.';
      }
    }

    state.previous = null;
    applyLayout(result, 'ai', usedModel);
    setStatus('generated');
    const seconds = Math.round((performance.now() - state.genStart) / 1000);
    const needsRevision = result.errors.length > 0;
    showMessage(dom.formMessage, needsRevision
      ? `Layout generated in ${seconds}s with ${result.errors.length} issue(s) — see Validation.${repairNote}`
      : `Layout generated by ${usedModel} in ${seconds}s.${repairNote}`, needsRevision ? 'error' : 'ok');
  } catch (err) {
    if (!isCurrent(req.id)) return; // cancelled or replaced: stay quiet
    setStatus('error');
    showError(dom.formMessage, err);
  } finally {
    endRequest(req.id);
  }
}

/* =====================================================================
   9. LAYOUT VALIDATION
   Never trust the AI. Everything rendered must pass through here.
   ===================================================================== */

function wallLength(room, wall) {
  return (wall === 'N' || wall === 'S') ? room.width_ft : room.length_ft;
}

// Nominal 3 ft door; smaller opening on narrow walls.
function doorWidthFor(wallLen) {
  return Math.min(NOMINAL_DOOR_WIDTH, Math.max(wallLen - 1, wallLen * 0.6));
}

// Returns the door opening geometry in plot coordinates, or null.
function doorSegment(room) {
  if (!room.door) return null;
  const { wall, offset_ft: off } = room.door;
  const width = doorWidthFor(wallLength(room, wall));
  const x0 = room.x_ft, y0 = room.y_ft, x1 = room.x_ft + room.width_ft, y1 = room.y_ft + room.length_ft;
  if (wall === 'N') return { wall, orientation: 'h', line: y0, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y0 }, along: { x: 1, y: 0 }, inward: { x: 0, y: 1 } };
  if (wall === 'S') return { wall, orientation: 'h', line: y1, start: x0 + off, end: x0 + off + width, width, hinge: { x: x0 + off, y: y1 }, along: { x: 1, y: 0 }, inward: { x: 0, y: -1 } };
  if (wall === 'W') return { wall, orientation: 'v', line: x0, start: y0 + off, end: y0 + off + width, width, hinge: { x: x0, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: 1, y: 0 } };
  return { wall, orientation: 'v', line: x1, start: y0 + off, end: y0 + off + width, width, hinge: { x: x1, y: y0 + off }, along: { x: 0, y: 1 }, inward: { x: -1, y: 0 } };
}

function validateDoor(door, room, warnings) {
  const isOpen = OPEN_TYPES.has(room.type);
  if (!door || typeof door !== 'object') {
    if (!isOpen) warnings.push(`"${room.name}" has no door information, so no opening is drawn.`);
    return null;
  }
  const wall = typeof door.wall === 'string' ? door.wall.trim().toUpperCase() : '';
  if (!['N', 'S', 'E', 'W'].includes(wall)) {
    warnings.push(`"${room.name}" has an invalid door wall ("${String(door.wall).slice(0, 10)}"), so no opening is drawn.`);
    return null;
  }
  const len = wallLength(room, wall);
  const width = doorWidthFor(len);
  const maxOffset = Math.max(0, len - width);
  let offset = Number(door.offset_ft);
  if (!Number.isFinite(offset)) {
    offset = maxOffset / 2;
    warnings.push(`"${room.name}" door offset was not a number; the door was centred on its ${wall} wall.`);
  } else if (offset < 0 || offset > maxOffset + EPS) {
    const clamped = clamp(offset, 0, maxOffset);
    if (!isOpen) warnings.push(`"${room.name}" door offset ${round2(offset)} ft did not fit its ${wall} wall and was moved to ${round2(clamped)} ft.`);
    offset = clamped;
  }
  return { wall, offset_ft: round2(offset) };
}

// Axis-aligned rectangle intersection. Touching edges (zero-width intersection) is allowed.
function findRoomOverlaps(rooms) {
  const overlaps = [];
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i], b = rooms[j];
      const ix = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
      const iy = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
      if (ix > EPS && iy > EPS) overlaps.push({ a: i, b: j, area: round2(ix * iy) });
    }
  }
  return overlaps;
}

const SIZE_RULES = {
  bedroom: { minArea: 70, minSide: 7 },
  bathroom: { minArea: 20, minSide: 4 },
  kitchen: { minArea: 40, minSide: 5 },
  drawing: { minArea: 80, minSide: 8 },
  lounge: { minArea: 80, minSide: 8 },
  carporch: { minArea: 120, minSide: 8.5 },
  corridor: { minSide: 3.5 },
  store: { minSide: 3 },
  other: { minSide: 3 },
  lawn: { minSide: 3 }
};

function checkRoomSizes(rooms, warnings) {
  rooms.forEach((r) => {
    const rule = SIZE_RULES[r.type];
    if (!rule) return;
    const area = r.width_ft * r.length_ft;
    const minSide = Math.min(r.width_ft, r.length_ft);
    if (rule.minArea && area < rule.minArea) {
      warnings.push(`"${r.name}" looks small for a ${TYPE_LABELS[r.type].toLowerCase()} (${Math.round(area)} sq ft). Advisory only.`);
    } else if (minSide < rule.minSide) {
      warnings.push(`"${r.name}" looks narrow (${round2(minSide)} ft). Advisory only.`);
    }
  });
}

function checkOpenSpacesAtFront(rooms, warnings) {
  rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type) && r.y_ft > EPS) {
      warnings.push(`"${r.name}" (${TYPE_LABELS[r.type].toLowerCase()}) is not at the front of the plot (starts at y = ${round2(r.y_ft)} ft).`);
    }
  });
}

function pointInRoom(px, py, r) {
  return px > r.x_ft + EPS && px < r.x_ft + r.width_ft - EPS && py > r.y_ft + EPS && py < r.y_ft + r.length_ft - EPS;
}

function sharesEdge(a, b) {
  const yOverlap = Math.min(a.y_ft + a.length_ft, b.y_ft + b.length_ft) - Math.max(a.y_ft, b.y_ft);
  const xOverlap = Math.min(a.x_ft + a.width_ft, b.x_ft + b.width_ft) - Math.max(a.x_ft, b.x_ft);
  const touchX = Math.abs(a.x_ft + a.width_ft - b.x_ft) < EPS || Math.abs(b.x_ft + b.width_ft - a.x_ft) < EPS;
  const touchY = Math.abs(a.y_ft + a.length_ft - b.y_ft) < EPS || Math.abs(b.y_ft + b.length_ft - a.y_ft) < EPS;
  return (touchX && yOverlap > 1) || (touchY && xOverlap > 1);
}

// Basic door-access check: where does each door lead, and can every room be reached from the street?
function checkDoorAccess(rooms, plot, warnings) {
  const W = plot.width_ft, L = plot.length_ft;
  const adjacency = rooms.map(() => new Set());
  const streetLinked = new Set();

  rooms.forEach((room, i) => {
    const isOpen = OPEN_TYPES.has(room.type);
    if (isOpen && room.y_ft <= EPS) streetLinked.add(i); // open front spaces touch the street
    const seg = doorSegment(room);
    if (!seg) return;
    const midX = seg.hinge.x + seg.along.x * seg.width / 2;
    const midY = seg.hinge.y + seg.along.y * seg.width / 2;
    const px = midX - seg.inward.x * 0.5; // step 0.5 ft outside the room
    const py = midY - seg.inward.y * 0.5;
    if (px < 0 || px > W || py < 0 || py > L) {
      if (py < 0) streetLinked.add(i);
      else if (!isOpen) warnings.push(`"${room.name}" door opens onto the plot's ${px < 0 ? 'left' : px > W ? 'right' : 'rear'} boundary wall.`);
      return;
    }
    const target = rooms.findIndex((other, j) => j !== i && pointInRoom(px, py, other));
    if (target === -1) {
      if (!isOpen) warnings.push(`"${room.name}" door opens into unallocated space, not into another room.`);
      return;
    }
    adjacency[i].add(target);
    adjacency[target].add(i);
  });

  // Open spaces have no walls, so adjacent open spaces connect directly.
  rooms.forEach((a, i) => {
    rooms.forEach((b, j) => {
      if (j > i && OPEN_TYPES.has(a.type) && OPEN_TYPES.has(b.type) && sharesEdge(a, b)) {
        adjacency[i].add(j);
        adjacency[j].add(i);
      }
    });
  });

  // Breadth-first search from the street.
  const reached = new Set(streetLinked);
  const queue = [...streetLinked];
  while (queue.length) {
    const cur = queue.shift();
    adjacency[cur].forEach((n) => { if (!reached.has(n)) { reached.add(n); queue.push(n); } });
  }
  rooms.forEach((room, i) => {
    if (!reached.has(i)) warnings.push(`"${room.name}" may not be reachable from the street through the drawn doors (simplified check).`);
  });
}

/**
 * validateLayout(rawLayout, requestedPlot)
 * Returns { layout, warnings, errors, renderable, overlaps, flagged, needsRevision }.
 * - Keeps the user's requested plot size.
 * - Trims partially outside rooms (with a warning); rejects invalid rooms (never invents replacements).
 * - Detects overlaps but does NOT move rooms to hide them.
 */
function validateLayout(raw, requestedPlot) {
  const warnings = [];
  const errors = [];
  const fail = (msg) => ({ layout: null, warnings, errors: [...errors, msg], renderable: false, overlaps: [], flagged: new Set(), needsRevision: true });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('The response is not a JSON object.');
  if (!raw.plot || typeof raw.plot !== 'object') return fail('The response has no "plot" object.');
  if (!Array.isArray(raw.rooms)) return fail('The response has no "rooms" list.');

  const W = Number(requestedPlot.width);
  const L = Number(requestedPlot.length);
  if (!Number.isFinite(W) || !Number.isFinite(L) || W <= 0 || L <= 0) return fail('The requested plot size is invalid.');

  const rw = Number(raw.plot.width_ft);
  const rl = Number(raw.plot.length_ft);
  if (!Number.isFinite(rw) || !Number.isFinite(rl)) {
    warnings.push(`The returned plot size was not numeric; your requested ${W} × ${L} ft plot was used.`);
  } else if (Math.abs(rw - W) > EPS || Math.abs(rl - L) > EPS) {
    warnings.push(`The AI returned a ${rw} × ${rl} ft plot; your requested ${W} × ${L} ft plot was kept.`);
  }

  let list = raw.rooms;
  if (list.length > MAX_ROOMS) {
    warnings.push(`Only the first ${MAX_ROOMS} of ${list.length} rooms were used (performance limit).`);
    list = list.slice(0, MAX_ROOMS);
  }

  const rooms = [];
  list.forEach((r, i) => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push(`Room ${i + 1} is not a valid object and was skipped.`);
      return;
    }
    let name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (!name) {
      name = `Room ${i + 1}`;
      warnings.push(`Room ${i + 1} had no name; it is shown as "${name}".`);
    }
    let type = typeof r.type === 'string' ? r.type.trim().toLowerCase() : '';
    if (!ROOM_TYPES.includes(type)) {
      warnings.push(`"${name}" had an unknown type ("${String(r.type).slice(0, 20)}"); it is shown as "other".`);
      type = 'other';
    }
    const x = Number(r.x_ft), y = Number(r.y_ft), w = Number(r.width_ft), l = Number(r.length_ft);
    if (![x, y, w, l].every(Number.isFinite)) {
      errors.push(`"${name}" has missing or non-numeric coordinates and was skipped.`);
      return;
    }
    if (w <= 0 || l <= 0) {
      errors.push(`"${name}" has zero or negative size and was skipped.`);
      return;
    }
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(W, x + w), y1 = Math.min(L, y + l);
    if (x1 - x0 < 1 || y1 - y0 < 1) {
      errors.push(`"${name}" lies outside the plot (or is too thin once trimmed) and was skipped.`);
      return;
    }
    const room = { name, type, x_ft: round2(x0), y_ft: round2(y0), width_ft: round2(x1 - x0), length_ft: round2(y1 - y0), door: null };
    if (Math.abs(x0 - x) > EPS || Math.abs(y0 - y) > EPS || Math.abs(x1 - (x + w)) > EPS || Math.abs(y1 - (y + l)) > EPS) {
      warnings.push(`"${name}" extended outside the plot and was trimmed to ${room.width_ft} × ${room.length_ft} ft.`);
    }
    room.door = validateDoor(r.door, room, warnings);
    rooms.push(room);
  });

  if (!rooms.length) return fail('No usable rooms were found.');

  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 1500) : '';
  const layout = { plot: { width_ft: W, length_ft: L }, rooms, notes };

  const overlaps = findRoomOverlaps(rooms);
  const flagged = new Set();
  overlaps.forEach(({ a, b, area }) => {
    flagged.add(a);
    flagged.add(b);
    errors.push(`Overlap: "${rooms[a].name}" and "${rooms[b].name}" overlap by ${area} sq ft.`);
  });

  checkRoomSizes(rooms, warnings);
  checkOpenSpacesAtFront(rooms, warnings);
  checkDoorAccess(rooms, layout.plot, warnings);

  return { layout, warnings, errors, renderable: true, overlaps, flagged, needsRevision: errors.length > 0 };
}


/* =====================================================================
   10. AREA CALCULATIONS
   ===================================================================== */

// Exact area of the union of rectangles (coordinate compression). Used when rooms overlap.
function rectUnionArea(rooms) {
  const xs = [...new Set(rooms.flatMap((r) => [r.x_ft, r.x_ft + r.width_ft]))].sort((a, b) => a - b);
  const ys = [...new Set(rooms.flatMap((r) => [r.y_ft, r.y_ft + r.length_ft]))].sort((a, b) => a - b);
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (rooms.some((r) => cx > r.x_ft && cx < r.x_ft + r.width_ft && cy > r.y_ft && cy < r.y_ft + r.length_ft)) {
        area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      }
    }
  }
  return area;
}

function calculateAreas(layout, overlaps) {
  const plot = layout.plot.width_ft * layout.plot.length_ft;
  let covered = 0, open = 0;
  layout.rooms.forEach((r) => {
    const a = r.width_ft * r.length_ft;
    if (OPEN_TYPES.has(r.type)) open += a; else covered += a;
  });
  const reliable = overlaps.length === 0;
  const allocated = reliable ? covered + open : rectUnionArea(layout.rooms);
  return { plot, covered, open, unallocated: Math.max(0, plot - allocated), reliable };
}

function renderStats() {
  const { layout, validation } = state;
  const a = calculateAreas(layout, validation.overlaps);
  dom.statRooms.textContent = String(layout.rooms.length);
  dom.statPlot.textContent = fmtArea(a.plot);
  dom.statCovered.textContent = a.reliable ? fmtArea(a.covered) : `⚠ ${fmtArea(a.covered)} (unreliable)`;
  dom.statOpen.textContent = a.reliable ? fmtArea(a.open) : `⚠ ${fmtArea(a.open)} (unreliable)`;
  dom.statUnallocated.textContent = fmtArea(a.unallocated);
  dom.statCovered.classList.toggle('unreliable', !a.reliable);
  dom.statOpen.classList.toggle('unreliable', !a.reliable);
}

function renderRoomSchedule() {
  const { layout, validation } = state;
  dom.roomTableBody.textContent = '';
  layout.rooms.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (validation.flagged.has(i)) tr.classList.add('row-flagged');
    if (i === state.selectedRoom) tr.classList.add('row-selected');
    tr.tabIndex = 0;
    tr.title = 'Click to highlight this room in the plan and 3D model';
    tr.addEventListener('click', () => selectRoom(i === state.selectedRoom ? -1 : i));
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRoom(i); }
    });
    const cells = [
      String(i + 1),
      null, // name cell built below (swatch + text)
      TYPE_LABELS[r.type] + (OPEN_TYPES.has(r.type) ? ' (open)' : ''),
      fmtFt(r.width_ft),
      fmtFt(r.length_ft),
      fmtArea(r.width_ft * r.length_ft)
    ];
    cells.forEach((text, c) => {
      const td = document.createElement('td');
      if (c === 1) {
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = ROOM_COLORS[r.type];
        td.append(sw, document.createTextNode(r.name + (validation.flagged.has(i) ? ' ⚠ overlap' : '')));
        td.dir = 'auto';
      } else {
        td.textContent = text;
      }
      tr.appendChild(td);
    });
    dom.roomTableBody.appendChild(tr);
  });
}

function renderValidation() {
  const v = state.validation;
  dom.warningList.textContent = '';
  if (v.errors.length) {
    dom.validationSummary.textContent = `⚠ Needs revision — ${v.errors.length} issue(s). Not a validated plan.`;
    dom.validationSummary.className = 'validation-summary bad';
  } else if (v.warnings.length) {
    dom.validationSummary.textContent = `✓ No overlaps; all rooms inside the plot. ${v.warnings.length} advisory warning(s).`;
    dom.validationSummary.className = 'validation-summary warn';
  } else {
    dom.validationSummary.textContent = '✓ Basic geometry checks passed (no overlaps, all rooms inside the plot, doors lead somewhere).';
    dom.validationSummary.className = 'validation-summary ok';
  }
  dom.validationCount.textContent = v.errors.length
    ? `${v.errors.length} issue(s)`
    : v.warnings.length ? `${v.warnings.length} advisory` : 'passed';
  dom.validationCount.className = `pill-count ${v.errors.length ? 'bad' : v.warnings.length ? 'warn' : 'ok'}`;
  if (v.errors.length) dom.validationDetails.open = true; // never hide serious problems
  v.errors.forEach((t) => addListItem(dom.warningList, `Error: ${t}`, 'issue-error'));
  v.warnings.forEach((t) => addListItem(dom.warningList, `Advisory: ${t}`, 'issue-warn'));
}

function addListItem(list, text, cls) {
  const li = document.createElement('li');
  li.textContent = text;
  if (cls) li.className = cls;
  li.dir = 'auto';
  list.appendChild(li);
}

function renderSourceInfo() {
  const { source, modelUsed, validation, layout } = state;
  let text, cls;
  if (source === 'sample') { text = 'Sample layout — not AI-generated.'; cls = 'badge-sample'; }
  else if (source === 'ai-edit') { text = `AI-edited layout · ${modelUsed}`; cls = 'badge-ai'; }
  else { text = `AI-generated layout · ${modelUsed}`; cls = 'badge-ai'; }
  if (validation.needsRevision) { text += ' · ⚠ needs revision'; cls = 'badge-revision'; }
  dom.sourceBadge.textContent = text;
  dom.sourceBadge.className = `source-badge ${cls}`;
  dom.notesText.textContent = layout.notes || '—';
  dom.modelUsed.textContent = source === 'sample'
    ? 'These notes belong to the built-in sample. No AI was used.'
    : `Generated by Google Gemini (${modelUsed}). AI output may contain mistakes.`;
}

// Applies a validated layout to the whole app: one source of truth for every view.
function applyLayout(validation, source, model = '') {
  if (three.tour) endTour();
  state.selectedRoom = -1;
  hideRoomInfo();
  state.layout = validation.layout;
  state.validation = validation;
  state.source = source;
  state.modelUsed = model;
  state.layoutVersion += 1;
  drawPlan();
  renderStats();
  renderRoomSchedule();
  renderValidation();
  renderSourceInfo();
  updateCost();
  dom.undoBtn.disabled = state.busy || !state.previous;
  if (three.ready && state.activeTab === '3d') buildHouseModel();
}

function loadSample(fromButton = true) {
  if (state.busy) return;
  const sample = JSON.parse(JSON.stringify(SAMPLE_LAYOUT));
  const result = validateLayout(sample, { width: sample.plot.width_ft, length: sample.plot.length_ft });
  setPlotInputs(sample.plot.width_ft, sample.plot.length_ft);
  state.previous = null;
  applyLayout(result, 'sample');
  if (fromButton) {
    setStatus('sample');
    showMessage(dom.formMessage, 'Sample layout loaded — not AI-generated. No request was sent to Gemini.', 'info');
  }
}


/* =====================================================================
   11. FURNITURE LAYOUT (illustrative, generated locally in JavaScript)
   Gemini never returns furniture. Instead, for every validated room we
   compute a small set of furniture "footprints" (axis-aligned rectangles
   in plot feet). The SAME list is drawn as symbols in 2D and as
   procedural models in 3D, so both views always agree.
   Placement steps per room:
     1. usable interior = room rectangle minus half the wall thickness;
     2. door clearance zones (3.5 ft deep) in front of every doorway;
     3. try furniture against walls, preferring walls without doors;
     4. reject anything outside the room, in a door zone or overlapping
        other furniture; skip items that do not fit.
   This is decoration only — not professional interior or accessibility planning.
   ===================================================================== */

// Facing direction (into the room) of an item whose BACK is against a wall.
const SIDE_FACING = { N: { x: 0, y: 1 }, S: { x: 0, y: -1 }, W: { x: 1, y: 0 }, E: { x: -1, y: 0 } };
const OPPOSITE = { N: 'S', S: 'N', W: 'E', E: 'W' };
const PERPENDICULAR = { N: ['W', 'E'], S: ['W', 'E'], W: ['N', 'S'], E: ['N', 'S'] };
const FLAT_KINDS = new Set(['rug', 'stone']);          // lie on the floor; may sit under furniture
const NON_COLLIDING = new Set(['rug', 'stone', 'shrub']); // walkthrough can pass over / through

// Front gate position (shared by 2D and 3D so they always agree).
function gateRange(layout) {
  const W = layout.plot.width_ft;
  const porch = layout.rooms.find((r) => r.type === 'carporch' && r.y_ft <= EPS && r.width_ft >= 6);
  let start, end;
  if (porch) { start = porch.x_ft + 1; end = porch.x_ft + porch.width_ft - 1; }
  else { start = W / 2 - 2; end = W / 2 + 2; }
  return { start: clamp(start, 0.5, W - 1.5), end: clamp(end, 1.5, W - 0.5) };
}

// Footprint rectangle of an item. N/S items have their width along x; W/E items along y.
function rectFor(side, cx, cy, w, d) {
  if (side === 'N' || side === 'S') return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - d / 2, y1: cy + d / 2 };
  return { x0: cx - d / 2, x1: cx + d / 2, y0: cy - w / 2, y1: cy + w / 2 };
}

function rectsOverlap(a, b) {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS;
}

function makeRoomContext(room, index, doorSegs, gate) {
  const open = OPEN_TYPES.has(room.type);
  const inset = open ? 0.4 : WALL_THICKNESS / 2 + 0.1;
  const x0 = room.x_ft, y0 = room.y_ft, x1 = x0 + room.width_ft, y1 = y0 + room.length_ft;
  const box = { x0: x0 + inset, y0: y0 + inset, x1: x1 - inset, y1: y1 - inset };
  const depth = open ? 2 : 3.5; // how far a door clearance zone reaches into the room
  const zones = [];
  const doorSides = new Set();

  // Any door (this room's or a neighbour's) lying on one of this room's edges reserves space.
  doorSegs.forEach((seg) => {
    if (seg.orientation === 'h') {
      if (seg.end <= x0 + EPS || seg.start >= x1 - EPS) return;
      const xa = seg.start - 0.5, xb = seg.end + 0.5;
      if (Math.abs(seg.line - y0) < EPS) { zones.push({ x0: xa, x1: xb, y0, y1: y0 + depth }); doorSides.add('N'); }
      else if (Math.abs(seg.line - y1) < EPS) { zones.push({ x0: xa, x1: xb, y0: y1 - depth, y1 }); doorSides.add('S'); }
    } else {
      if (seg.end <= y0 + EPS || seg.start >= y1 - EPS) return;
      const ya = seg.start - 0.5, yb = seg.end + 0.5;
      if (Math.abs(seg.line - x0) < EPS) { zones.push({ x0, x1: x0 + depth, y0: ya, y1: yb }); doorSides.add('W'); }
      else if (Math.abs(seg.line - x1) < EPS) { zones.push({ x0: x1 - depth, x1, y0: ya, y1: yb }); doorSides.add('E'); }
    }
  });
  // Keep the path from the front gate clear (the car porch is a driveway, so it is exempt).
  if (room.type !== 'carporch' && y0 <= EPS && gate.end > x0 && gate.start < x1) {
    zones.push({ x0: gate.start - 0.5, x1: gate.end + 0.5, y0: 0, y1: 3.5 });
    doorSides.add('N');
  }

  const wallLen = (s) => (s === 'N' || s === 'S') ? box.x1 - box.x0 : box.y1 - box.y0;
  const ownDoor = room.door ? room.door.wall : null;
  // Prefer: the wall facing the door, then long walls without doors, then door walls.
  const score = (s) => (doorSides.has(s) ? 100 : 0) + (ownDoor && s === OPPOSITE[ownDoor] ? -50 : 0) - wallLen(s);
  const wallOrder = ['N', 'S', 'W', 'E'].sort((a, b) => score(a) - score(b));

  return { room, index, box, zones, doorSides, wallOrder, wallLen, items: [], iw: box.x1 - box.x0, il: box.y1 - box.y0 };
}

// The core rule check used by every placement.
function canPlaceFurniture(ctx, rect, flat) {
  const b = ctx.box;
  if (rect.x0 < b.x0 - 1e-6 || rect.y0 < b.y0 - 1e-6 || rect.x1 > b.x1 + 1e-6 || rect.y1 > b.y1 + 1e-6) return false;
  if (flat) return true;
  if (ctx.zones.some((z) => rectsOverlap(z, rect))) return false;
  return !ctx.items.some((it) => !FLAT_KINDS.has(it.kind) && rectsOverlap(it.rect, rect));
}

function wallRange(ctx, side) {
  return (side === 'N' || side === 'S') ? [ctx.box.x0, ctx.box.x1] : [ctx.box.y0, ctx.box.y1];
}

// Centre of an item of depth d pushed against `side` at position `along` on that wall.
function centerAgainst(ctx, side, along, d) {
  const b = ctx.box;
  if (side === 'N') return [along, b.y0 + d / 2];
  if (side === 'S') return [along, b.y1 - d / 2];
  if (side === 'W') return [b.x0 + d / 2, along];
  return [b.x1 - d / 2, along];
}

function addItem(ctx, kind, side, cx, cy, w, d, extra = {}) {
  const item = { kind, room: ctx.index, side, cx, cy, w, d, rect: rectFor(side, cx, cy, w, d), ...extra };
  ctx.items.push(item);
  return item;
}

function placeAt(ctx, kind, side, cx, cy, w, d, extra = {}) {
  const rect = rectFor(side, cx, cy, w, d);
  return canPlaceFurniture(ctx, rect, FLAT_KINDS.has(kind)) ? addItem(ctx, kind, side, cx, cy, w, d, extra) : null;
}

/**
 * placeAgainstWall(ctx, kind, side, w, d, opts)
 * Slides an item along one wall and keeps the first valid position.
 * opts.along: try only this exact position. opts.corner: prefer corners.
 */
function placeAgainstWall(ctx, kind, side, w, d, opts = {}) {
  if (!(w > 0) || !(d > 0)) return null;
  const [start, end] = wallRange(ctx, side);
  if (end - start < w - 1e-6) return null;
  let candidates;
  if (opts.along !== undefined) {
    candidates = [opts.along];
  } else {
    const mid = (start + end) / 2;
    candidates = [mid, end - w / 2];
    for (let a = start + w / 2; a <= end - w / 2 + 1e-6; a += 0.5) candidates.push(a);
    const gapToCorner = (a) => Math.min(a - w / 2 - start, end - (a + w / 2));
    candidates.sort(opts.corner ? (p, q) => gapToCorner(p) - gapToCorner(q) : (p, q) => Math.abs(p - mid) - Math.abs(q - mid));
  }
  for (const a of candidates) {
    const [cx, cy] = centerAgainst(ctx, side, a, d);
    const rect = rectFor(side, cx, cy, w, d);
    if (canPlaceFurniture(ctx, rect, FLAT_KINDS.has(kind))) return addItem(ctx, kind, side, cx, cy, w, d, { along: a, ...(opts.extra || {}) });
  }
  return null;
}

function placeInCorner(ctx, kind, size) {
  for (const side of ctx.wallOrder) {
    const item = placeAgainstWall(ctx, kind, side, size, size, { corner: true });
    if (item) return item;
  }
  return null;
}

// Edge of an item facing into the room (used to space sofas and tables).
function frontEdge(item) {
  const r = item.rect;
  return { N: r.y1, S: r.y0, W: r.x1, E: r.x0 }[item.side];
}

// ---------- Room furnishers ----------

function furnishBedroom(ctx) {
  const sizes = Math.min(ctx.iw, ctx.il) >= 9 ? [[5, 6.6, 'double'], [3.5, 6.6, 'single']] : [[3.5, 6.6, 'single']];
  let bed = null;
  for (const [w, d, variant] of sizes) {
    for (const side of ctx.wallOrder) {
      bed = placeAgainstWall(ctx, 'bed', side, w, d, { extra: { variant } });
      if (bed) break;
    }
    if (bed) break;
  }
  if (bed) {
    // Bedside tables either side of the headboard.
    [-1, 1].forEach((sign) => placeAgainstWall(ctx, 'bedside', bed.side, 1.5, 1.4, { along: bed.along + sign * (bed.w / 2 + 0.85) }));
    // Small rug at the foot of the bed.
    const f = SIDE_FACING[bed.side];
    placeAt(ctx, 'rug', bed.side, bed.cx + f.x * (bed.d / 2 + 0.6), bed.cy + f.y * (bed.d / 2 + 0.6), bed.w + 1.5, 3);
  }
  for (const side of ctx.wallOrder) {
    if (bed && side === bed.side) continue;
    if (placeAgainstWall(ctx, 'wardrobe', side, 4, 2, { corner: true }) || placeAgainstWall(ctx, 'wardrobe', side, 3, 2, { corner: true })) break;
  }
}

// Lounge (TV + sofa) or drawing room (formal facing sofas + side tables).
function furnishLounge(ctx, formal) {
  for (const focusSide of ctx.wallOrder) {
    const seatSide = OPPOSITE[focusSide];
    const across = (focusSide === 'N' || focusSide === 'S') ? ctx.il : ctx.iw;
    if (across < 8.5) continue;
    const mark = ctx.items.length;
    const focusLen = Math.min(formal ? 5.5 : 5, ctx.wallLen(focusSide) - 1);
    const focus = formal
      ? placeAgainstWall(ctx, 'sofa', focusSide, focusLen, 2.8, { extra: { seats: 2 } })
      : placeAgainstWall(ctx, 'tv', focusSide, focusLen, 1.4);
    if (!focus) continue;
    const seatLen = ctx.wallLen(seatSide);
    const sofaW = seatLen >= 8 ? 7 : seatLen >= 6.2 ? 5.5 : 0;
    const seats = sofaW >= 7 ? 3 : 2;
    const sofa = sofaW
      ? (placeAgainstWall(ctx, 'sofa', seatSide, sofaW, 2.9, { along: focus.along, extra: { seats } }) ||
         placeAgainstWall(ctx, 'sofa', seatSide, sofaW, 2.9, { extra: { seats } }))
      : null;
    if (!sofa) { ctx.items.length = mark; continue; } // undo the focus piece and try another wall
    const gap = Math.abs(frontEdge(sofa) - frontEdge(focus));
    if (gap >= 5) {
      const mid = (frontEdge(sofa) + frontEdge(focus)) / 2;
      const horizontal = seatSide === 'N' || seatSide === 'S';
      const cx = horizontal ? sofa.cx : mid;
      const cy = horizontal ? mid : sofa.cy;
      placeAt(ctx, 'rug', seatSide, cx, cy, Math.min(sofa.w + 1, 8), Math.min(gap - 0.6, 5.5));
      placeAt(ctx, 'coffeeTable', seatSide, cx, cy, 3.5, 1.8);
    }
    if (formal) {
      [-1, 1].forEach((sign) => placeAgainstWall(ctx, 'sideTable', seatSide, 1.5, 1.5, { along: sofa.along + sign * (sofa.w / 2 + 0.85) }));
    } else {
      for (const side of PERPENDICULAR[seatSide]) if (placeAgainstWall(ctx, 'armchair', side, 2.6, 2.6)) break;
    }
    placeInCorner(ctx, 'plant', 1.5);
    return;
  }
  // Fallback for awkward rooms: one sofa wherever it fits.
  for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'sofa', side, 5.5, 2.9, { extra: { seats: 2 } })) break;
}

// A run of 2 ft kitchen units along one wall, optionally starting with a fridge at a corner.
function placeCabinetRun(ctx, side, withFridge, maxUnits = 8) {
  const [start, end] = wallRange(ctx, side);
  const units = [];
  let from = start, to = end;
  if (withFridge) {
    const fridge = placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { along: start + 1.25 }) ||
                   placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { along: end - 1.25 });
    if (fridge) { if (fridge.along < (start + end) / 2) from = start + 2.5; else to = end - 2.5; }
  }
  for (let a = from + 1; a + 1 <= to + 1e-6 && units.length < maxUnits; a += 2) {
    const unit = placeAgainstWall(ctx, 'cabinet', side, 2, 2, { along: a, extra: { variant: 'plain' } });
    if (unit) units.push(unit);
  }
  return units;
}

function furnishKitchen(ctx) {
  const sides = ctx.wallOrder.slice().sort((a, b) => (ctx.doorSides.has(a) - ctx.doorSides.has(b)) || (ctx.wallLen(b) - ctx.wallLen(a)));
  let main = null;
  for (const side of sides) {
    const mark = ctx.items.length;
    const units = placeCabinetRun(ctx, side, true);
    if (units.length >= 2) { main = { side, units }; break; }
    ctx.items.length = mark; // roll back and try another wall
  }
  if (!main) {
    for (const side of sides) if (placeAgainstWall(ctx, 'cabinet', side, 2, 2, { extra: { variant: 'stove' } })) return;
    return;
  }
  // No room for the fridge at the run's ends (e.g. doors nearby): try any free corner.
  if (!ctx.items.some((i) => i.kind === 'fridge')) {
    for (const side of sides) if (placeAgainstWall(ctx, 'fridge', side, 2.5, 2.3, { corner: true })) break;
  }
  // Straight run; becomes L-shaped when the main wall is short.
  if (main.units.length < 4) {
    for (const side of PERPENDICULAR[main.side]) if (placeCabinetRun(ctx, side, false, 3).length) break;
  }
  const n = main.units.length;
  const sink = main.units[Math.floor(n / 2)];
  const stove = main.units[n - 1] !== sink ? main.units[n - 1] : main.units[0];
  sink.variant = 'sink';
  stove.variant = 'stove';
}

function furnishBathroom(ctx) {
  if (ctx.iw * ctx.il >= 30 && Math.min(ctx.iw, ctx.il) >= 4.5) {
    for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'shower', side, 3, 3, { corner: true })) break;
  }
  for (const side of ctx.wallOrder) if (placeAgainstWall(ctx, 'toilet', side, 1.7, 2.5, { corner: true })) break;
  for (const side of ctx.wallOrder) {
    if (placeAgainstWall(ctx, 'vanity', side, 2.4, 1.7) || placeAgainstWall(ctx, 'vanity', side, 1.8, 1.4)) break;
  }
}

function furnishStore(ctx) {
  let count = 0;
  for (const side of ctx.wallOrder) {
    if (count >= 2) break;
    const w = Math.min(4, ctx.wallLen(side) - 0.5);
    if (w >= 2 && placeAgainstWall(ctx, 'shelf', side, w, 1.3)) count++;
  }
}

// A compact car, parked along the porch's longer direction, leaving a 3 ft walkway beside it.
function furnishCarPorch(ctx) {
  const carW = 5.6, carL = 12.5;
  const b = ctx.box;
  const alongY = ctx.il >= ctx.iw;
  const across = alongY ? ctx.iw : ctx.il;
  const lengthwise = alongY ? ctx.il : ctx.iw;
  if (across < carW + 3 || lengthwise < carL) return; // does not fit with a walkway: no car
  const overlapWithZones = (rect) => ctx.zones.reduce((sum, z) => sum + Math.max(0, Math.min(rect.x1, z.x1) - Math.max(rect.x0, z.x0)) * Math.max(0, Math.min(rect.y1, z.y1) - Math.max(rect.y0, z.y0) + 6), 0);
  const options = [];
  if (alongY) {
    for (const cy of [b.y0 + carL / 2, b.y1 - carL / 2]) for (const cx of [b.x0 + carW / 2 + 0.3, b.x1 - carW / 2 - 0.3]) options.push(['N', cx, cy]);
  } else {
    for (const cx of [b.x0 + carL / 2, b.x1 - carL / 2]) for (const cy of [b.y0 + carW / 2 + 0.3, b.y1 - carW / 2 - 0.3]) options.push(['W', cx, cy]);
  }
  // Prefer the side that keeps the door / walkway area most open.
  options.sort((p, q) => overlapWithZones(rectFor(p[0], p[1], p[2], carW, carL)) - overlapWithZones(rectFor(q[0], q[1], q[2], carW, carL)));
  for (const [side, cx, cy] of options) if (placeAt(ctx, 'car', side, cx, cy, carW, carL)) return;
}

function furnishLawn(ctx, layout) {
  const b = ctx.box;
  const room = ctx.room;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  if (Math.min(ctx.iw, ctx.il) >= 7) {
    const corners = [[b.x1 - 1.6, b.y1 - 1.6], [b.x0 + 1.6, b.y1 - 1.6], [b.x1 - 1.6, b.y0 + 1.6], [b.x0 + 1.6, b.y0 + 1.6]];
    for (const [cx, cy] of corners) if (placeAt(ctx, 'tree', 'S', cx, cy, 3, 3)) break;
  }
  // Shrubs along the edges that touch the plot boundary (not along the house).
  const step = 2.2;
  if (room.x_ft <= EPS) for (let y = b.y0 + 0.8; y <= b.y1 - 0.7; y += step) placeAt(ctx, 'shrub', 'S', b.x0 + 0.7, y, 1.4, 1.4);
  if (room.x_ft + room.width_ft >= W - EPS) for (let y = b.y0 + 0.8; y <= b.y1 - 0.7; y += step) placeAt(ctx, 'shrub', 'S', b.x1 - 0.7, y, 1.4, 1.4);
  if (room.y_ft <= EPS) for (let x = b.x0 + 0.8; x <= b.x1 - 0.7; x += step) placeAt(ctx, 'shrub', 'S', x, b.y0 + 0.7, 1.4, 1.4);
  if (room.y_ft + room.length_ft >= L - EPS) for (let x = b.x0 + 0.8; x <= b.x1 - 0.7; x += step) placeAt(ctx, 'shrub', 'S', x, b.y1 - 0.7, 1.4, 1.4);
  // A short stepping-stone path through the middle.
  if (ctx.il >= 6) for (let y = b.y0 + 1.2; y <= b.y1 - 1; y += 2) placeAt(ctx, 'stone', 'S', (b.x0 + b.x1) / 2, y, 1.6, 1.1);
  if (!ctx.items.some((i) => i.kind === 'shrub' || i.kind === 'tree')) { placeInCorner(ctx, 'plant', 1.5); placeInCorner(ctx, 'plant', 1.5); }
}

const FURNISHERS = {
  bedroom: furnishBedroom,
  lounge: (ctx) => furnishLounge(ctx, false),
  drawing: (ctx) => furnishLounge(ctx, true),
  kitchen: furnishKitchen,
  bathroom: furnishBathroom,
  store: furnishStore,
  carporch: furnishCarPorch,
  lawn: furnishLawn
  // corridor and other: intentionally left empty (keep circulation clear / use unknown)
};

function computeFurnitureLayout(layout, flagged) {
  const doorSegs = layout.rooms.filter((r) => !OPEN_TYPES.has(r.type)).map(doorSegment).filter(Boolean);
  const gate = gateRange(layout);
  const items = [];
  layout.rooms.forEach((room, index) => {
    if (flagged.has(index)) return; // overlapping rooms are unreliable: leave them unfurnished
    const ctx = makeRoomContext(room, index, doorSegs, gate);
    const furnish = FURNISHERS[room.type];
    if (furnish) furnish(ctx, layout);
    items.push(...ctx.items);
  });
  return items;
}

// Cached per layout so 2D and 3D use the identical list.
function getFurniture() {
  if (!state.layout) return [];
  if (state.furnitureVersion !== state.layoutVersion) {
    state.furniture = computeFurnitureLayout(state.layout, state.validation.flagged);
    state.furnitureVersion = state.layoutVersion;
  }
  return state.furniture;
}


/* =====================================================================
   12. 2D CANVAS RENDERER (presentation floor plan)
   Walls come from the same shared-wall builder as the 3D model, and the
   furniture symbols come from getFurniture(), so 2D and 3D always agree.
   ===================================================================== */

let planCtx = null;
let planTransform = null; // last screen transform, used for click hit-testing

function drawPlan() {
  const canvas = dom.planCanvas;
  const rect = canvas.parentElement.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return; // tab hidden
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  if (!planCtx) planCtx = canvas.getContext('2d');
  planCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawFloorPlan(planCtx, rect.width, rect.height, {});
}

function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

function drawLegend(ctx, layout, flagged, x, y, maxWidth) {
  const types = ROOM_TYPES.filter((t) => layout.rooms.some((r) => r.type === t));
  const items = types.map((t) => ({ label: TYPE_LABELS[t], color: lighten(ROOM_COLORS[t], 0.25) }));
  if (flagged.size) items.push({ label: 'Overlap (needs revision)', color: '#e5484d' });
  ctx.font = `12px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let cx = x, cy = y + 8;
  items.forEach((item) => {
    const w = 18 + ctx.measureText(item.label).width + 14;
    if (cx + w > x + maxWidth && cx > x) { cx = x; cy += 20; }
    ctx.fillStyle = item.color;
    ctx.fillRect(cx, cy - 6, 12, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy - 5.5, 11, 11);
    ctx.fillStyle = '#333';
    ctx.fillText(item.label, cx + 17, cy);
    cx += w;
  });
  return cy + 10;
}

// Splits text into at most `maxLines` lines that fit `maxWidth`. Returns null if impossible.
function wrapText(ctx, text, maxWidth, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) current = test;
    else {
      if (!current) return null;
      lines.push(current);
      current = word;
      if (ctx.measureText(current).width > maxWidth) return null;
    }
  }
  if (current) lines.push(current);
  return lines.length <= maxLines ? lines : null;
}

// Subtle flooring hints inside a room rectangle (canvas pixels).
function drawFloorHint(ctx, type, x, y, w, h, s) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(60,50,40,0.08)';
  ctx.lineWidth = 1;
  const lines = (stepX, stepY) => {
    ctx.beginPath();
    if (stepX) for (let px = x + stepX; px < x + w; px += stepX) { ctx.moveTo(px, y); ctx.lineTo(px, y + h); }
    if (stepY) for (let py = y + stepY; py < y + h; py += stepY) { ctx.moveTo(x, py); ctx.lineTo(x + w, py); }
    ctx.stroke();
  };
  if (type === 'bedroom' || type === 'lounge') lines(0, Math.max(6, 0.75 * s));       // planks
  else if (type === 'bathroom') lines(Math.max(5, s), Math.max(5, s));                  // 1 ft tiles
  else if (type === 'carporch') lines(Math.max(8, 2 * s), Math.max(6, s));               // pavers
  else if (type === 'lawn') {
    ctx.fillStyle = 'rgba(60,110,50,0.18)';
    for (let i = 0; i < (w * h) / 90; i++) ctx.fillRect(x + ((i * 37) % w), y + ((i * 53) % h), 1.5, 1.5);
  } else lines(Math.max(8, 2 * s), Math.max(8, 2 * s));                                  // 2 ft tiles
  ctx.restore();
}

// Top-down symbol for one furniture item, drawn in the item's local frame.
// Local frame: x across the item's width, +y = its front (towards the room), back at -d/2.
function drawFurnitureSymbol(ctx, item, P, s) {
  const [cx, cy] = P(item.cx, item.cy);
  const f = SIDE_FACING[item.side];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(-f.x, -f.y)); // plan facing (fx, fy) -> canvas (fx, -fy)
  const w = item.w * s, d = item.d * s;
  const L = -w / 2, T = -d / 2;
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#7a6a58';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  const box = (x, y, bw, bh, fill = true) => { if (fill) ctx.fillRect(x, y, bw, bh); ctx.strokeRect(x, y, bw, bh); };
  const circle = (x, y, r, fill = true) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); if (fill) ctx.fill(); ctx.stroke(); };
  const ellipse = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
  switch (item.kind) {
    case 'bed': {
      box(L, T, w, d);
      ctx.fillStyle = 'rgba(140,110,80,0.35)'; box(L, T, w, 0.25 * s);
      ctx.fillStyle = '#fff';
      const pillows = item.variant === 'double' ? 2 : 1;
      const pw = (w - 0.6 * s) / pillows;
      for (let i = 0; i < pillows; i++) box(L + 0.3 * s + i * pw + 0.05 * s, T + 0.4 * s, pw - 0.1 * s, 0.9 * s);
      ctx.beginPath(); ctx.moveTo(L, T + d * 0.4); ctx.lineTo(L + w, T + d * 0.4); ctx.stroke();
      break;
    }
    case 'bedside': box(L, T, w, d); circle(0, 0, 0.35 * s, false); break;
    case 'wardrobe': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(0, T); ctx.lineTo(0, T + d); ctx.moveTo(L, T + d - 0.2 * s); ctx.lineTo(L + w, T + d - 0.2 * s); ctx.stroke(); break;
    case 'sofa':
    case 'armchair': {
      box(L, T, w, d);
      ctx.beginPath();
      ctx.moveTo(L, T + 0.6 * s); ctx.lineTo(L + w, T + 0.6 * s);
      ctx.moveTo(L + 0.4 * s, T + 0.6 * s); ctx.lineTo(L + 0.4 * s, T + d);
      ctx.moveTo(L + w - 0.4 * s, T + 0.6 * s); ctx.lineTo(L + w - 0.4 * s, T + d);
      const seats = item.kind === 'armchair' ? 1 : (item.seats || 2);
      const inner = w - 0.8 * s;
      for (let i = 1; i < seats; i++) { const px = L + 0.4 * s + (inner / seats) * i; ctx.moveTo(px, T + 0.6 * s); ctx.lineTo(px, T + d); }
      ctx.stroke();
      break;
    }
    case 'coffeeTable':
    case 'sideTable': ctx.fillStyle = 'rgba(190,160,120,0.35)'; box(L, T, w, d); break;
    case 'tv': box(L, T, w, d); ctx.fillStyle = '#333'; ctx.fillRect(L + w * 0.12, T + 0.15 * s, w * 0.76, Math.max(1.5, 0.15 * s)); break;
    case 'rug': ctx.setLineDash([3, 3]); ctx.fillStyle = 'rgba(185,141,106,0.12)'; box(L, T, w, d); ctx.setLineDash([]); break;
    case 'cabinet': {
      ctx.fillStyle = 'rgba(235,230,220,0.9)'; box(L, T, w, d);
      ctx.beginPath(); ctx.moveTo(L, T + d - 0.15 * s); ctx.lineTo(L + w, T + d - 0.15 * s); ctx.stroke();
      ctx.fillStyle = '#fff';
      if (item.variant === 'sink') { box(L + w * 0.2, T + d * 0.25, w * 0.6, d * 0.45); circle(0, T + d * 0.47, 0.08 * s, false); }
      if (item.variant === 'stove') [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => circle(a * w * 0.22, b * d * 0.2, 0.22 * s, false));
      break;
    }
    case 'fridge': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L + w, T + d); ctx.stroke(); break;
    case 'toilet': box(L + w * 0.1, T, w * 0.8, d * 0.28); ellipse(0, T + d * 0.6, w * 0.36, d * 0.3); break;
    case 'vanity': box(L, T, w, d); ellipse(0, T + d * 0.5, w * 0.25, d * 0.28); break;
    case 'shower': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, T); ctx.lineTo(L + w, T + d); ctx.moveTo(L + w, T); ctx.lineTo(L, T + d); ctx.stroke(); circle(0, 0, 0.15 * s, false); break;
    case 'shelf': box(L, T, w, d); ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(L + w, 0); ctx.stroke(); break;
    case 'car': {
      ctx.fillStyle = 'rgba(210,214,218,0.95)';
      ctx.beginPath();
      const r = Math.min(w, d) * 0.18;
      ctx.moveTo(L + r, T); ctx.lineTo(L + w - r, T); ctx.quadraticCurveTo(L + w, T, L + w, T + r);
      ctx.lineTo(L + w, T + d - r); ctx.quadraticCurveTo(L + w, T + d, L + w - r, T + d);
      ctx.lineTo(L + r, T + d); ctx.quadraticCurveTo(L, T + d, L, T + d - r); ctx.lineTo(L, T + r); ctx.quadraticCurveTo(L, T, L + r, T);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(80,95,105,0.5)';
      box(L + w * 0.12, T + d * 0.55, w * 0.76, d * 0.13); // windscreen (front of car is +y)
      box(L + w * 0.12, T + d * 0.2, w * 0.76, d * 0.1);   // rear window
      break;
    }
    case 'tree': ctx.fillStyle = 'rgba(95,138,82,0.45)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, 2.4 * s); circle(0, 0, 0.4 * s); break;
    case 'shrub': ctx.fillStyle = 'rgba(95,138,82,0.55)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, w / 2); break;
    case 'plant': ctx.fillStyle = 'rgba(95,138,82,0.5)'; ctx.strokeStyle = '#5f8a52'; circle(0, 0, w * 0.4); break;
    case 'stone': ctx.fillStyle = 'rgba(200,195,182,0.9)'; ctx.strokeStyle = '#a9a294'; ellipse(0, 0, w / 2, d / 2); break;
    default: box(L, T, w, d);
  }
  ctx.restore();
}

/**
 * drawFloorPlan(ctx, width, height, opts)
 * Draws the current layout to any 2D context (screen canvas or export canvas).
 * Uniform scale keeps proportions; the street is drawn at the bottom.
 */
function drawFloorPlan(ctx, cw, ch, opts) {
  const layout = state.layout;
  ctx.save();
  ctx.fillStyle = '#fbfaf6';
  ctx.fillRect(0, 0, cw, ch);

  if (!layout) {
    ctx.fillStyle = '#6b6b6b';
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('No layout yet — load the sample or generate a design.', cw / 2, ch / 2);
    ctx.restore();
    return;
  }

  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const flagged = state.validation ? state.validation.flagged : new Set();
  const showFurniture = state.view.furniture;
  let top = opts.forExport ? 12 : 44; // on screen, leave room for the source badge

  if (opts.forExport) {
    ctx.fillStyle = '#173F35';
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Naqsha | نقشہ — Concept floor plan', 20, 38);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = '#5d5d5a';
    const src = state.source === 'sample' ? 'Sample layout — not AI-generated' : `AI-generated (${state.modelUsed})`;
    ctx.fillText(`${src} · Plot ${W} × ${L} ft · ${state.validation.needsRevision ? 'NEEDS REVISION (see warnings)' : 'basic geometry checks passed'}`, 20, 62);
    top = 78;
  }

  top = drawLegend(ctx, layout, flagged, 16, top, cw - 32) + 6;

  const leftReserve = 58, rightReserve = 26, topDim = 30;
  const bottomReserve = opts.forExport ? 112 : 66;
  const availW = cw - leftReserve - rightReserve;
  const availH = ch - top - topDim - bottomReserve;
  const s = Math.max(0.5, Math.min(availW / W, availH / L));
  const pw = W * s, ph = L * s;
  const ox = leftReserve + (availW - pw) / 2;
  const oy = top + topDim;
  const P = (x, y) => [ox + x * s, oy + (L - y) * s]; // plot feet -> canvas pixels (street at bottom)
  if (!opts.forExport) planTransform = { ox, oy, s, W, L };

  // Plot ground.
  ctx.fillStyle = '#efece2';
  ctx.fillRect(ox, oy, pw, ph);

  // Room fills (pale architectural tints) and flooring hints.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    ctx.fillStyle = lighten(ROOM_COLORS[r.type], 0.45);
    ctx.fillRect(x, y, w, h);
    drawFloorHint(ctx, r.type, x, y, w, h, s);
    if (flagged.has(i)) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.strokeStyle = 'rgba(229,72,77,0.45)';
      ctx.lineWidth = 2;
      for (let dd = -h; dd < w; dd += 10) { ctx.beginPath(); ctx.moveTo(x + dd, y + h); ctx.lineTo(x + dd + h, y); ctx.stroke(); }
      ctx.restore();
    }
  });

  // Illustrative furniture symbols (same placements as the 3D model).
  if (showFurniture) getFurniture().forEach((item) => drawFurnitureSymbol(ctx, item, P, s));

  // Open spaces: dashed outline (no walls).
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#6f6a60';
  ctx.lineWidth = 1.5;
  layout.rooms.forEach((r) => {
    if (!OPEN_TYPES.has(r.type)) return;
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.strokeRect(x, y, r.width_ft * s, r.length_ft * s);
  });
  ctx.setLineDash([]);

  // Walls: filled with true conceptual thickness from the shared-wall builder.
  const t = WALL_THICKNESS;
  const { solids } = buildWallSegments(layout);
  ctx.fillStyle = '#2c302e';
  solids.forEach((seg) => {
    let a = seg.start, b = seg.end;
    if (seg.capStart) a -= t / 2;
    if (seg.capEnd) b += t / 2;
    if (seg.orientation === 'h') {
      const [x0, y0] = P(a, seg.line + t / 2);
      ctx.fillRect(x0, y0, (b - a) * s, Math.max(2, t * s));
    } else {
      const [x0, y0] = P(seg.line - t / 2, b);
      ctx.fillRect(x0, y0, Math.max(2, t * s), (b - a) * s);
    }
  });

  // Overlap outlines on top of walls.
  layout.rooms.forEach((r, i) => {
    if (!flagged.has(i)) return;
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.strokeStyle = '#c62828';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, r.width_ft * s, r.length_ft * s);
  });

  // Door swings (quarter arcs) for enclosed rooms.
  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const seg = doorSegment(r);
    if (!seg) return;
    ctx.strokeStyle = '#5b5b5b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI / 2;
      const px = seg.hinge.x + (seg.along.x * Math.cos(a) + seg.inward.x * Math.sin(a)) * seg.width;
      const py = seg.hinge.y + (seg.along.y * Math.cos(a) + seg.inward.y * Math.sin(a)) * seg.width;
      const [cx, cy] = P(px, py);
      if (k === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    const hinge = P(seg.hinge.x, seg.hinge.y);
    const leaf = P(seg.hinge.x + seg.inward.x * seg.width, seg.hinge.y + seg.inward.y * seg.width);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8a6a4a';
    ctx.beginPath(); ctx.moveTo(hinge[0], hinge[1]); ctx.lineTo(leaf[0], leaf[1]); ctx.stroke();
  });

  // Selected room highlight.
  if (state.selectedRoom >= 0 && layout.rooms[state.selectedRoom]) {
    const r = layout.rooms[state.selectedRoom];
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    ctx.fillStyle = 'rgba(47,133,90,0.12)';
    ctx.fillRect(x, y, r.width_ft * s, r.length_ft * s);
    ctx.strokeStyle = '#2f855a';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, r.width_ft * s - 3, r.length_ft * s - 3);
  }

  // Plot boundary with front gate gap.
  const gate = gateRange(layout);
  ctx.strokeStyle = '#173F35';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const [gx0, gy0] = P(gate.start, 0);
  const [gx1] = P(gate.end, 0);
  ctx.moveTo(gx0, gy0);
  ctx.lineTo(ox, oy + ph); ctx.lineTo(ox, oy); ctx.lineTo(ox + pw, oy); ctx.lineTo(ox + pw, oy + ph); ctx.lineTo(gx1, gy0);
  ctx.stroke();

  // Room labels: name + size (+ area when there is room), or a numbered tag.
  layout.rooms.forEach((r, i) => {
    const [x, y] = P(r.x_ft, r.y_ft + r.length_ft);
    const w = r.width_ft * s, h = r.length_ft * s;
    const cx = x + w / 2, cy = y + h / 2;
    const prefix = flagged.has(i) ? '⚠ ' : '';
    const dims = `${round2(r.width_ft)} × ${round2(r.length_ft)} ft`;
    const base = clamp(s * 0.85, 10, 14);
    let drawn = false;
    for (const fs of [base, base - 2, 9]) {
      ctx.font = `700 ${fs}px ${FONT}`;
      const lines = wrapText(ctx, `${prefix}${r.name.toUpperCase()}`, w - 8, 2);
      if (!lines) continue;
      const lineH = fs * 1.2;
      const smallFs = Math.max(8.5, fs - 2);
      const total = lines.length * lineH + smallFs * 1.25;
      ctx.font = `${smallFs}px ${FONT}`;
      if (total > h - 6 || ctx.measureText(dims).width > w - 8) continue;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(251,250,246,0.9)'; // halo keeps text readable over furniture
      let ly = cy - total / 2 + lineH / 2;
      ctx.font = `700 ${fs}px ${FONT}`;
      lines.forEach((line) => {
        ctx.strokeText(line, cx, ly);
        ctx.fillStyle = flagged.has(i) ? '#8f1d1d' : '#252A28';
        ctx.fillText(line, cx, ly);
        ly += lineH;
      });
      ctx.font = `${smallFs}px ${FONT}`;
      const dy = ly - lineH / 2 + smallFs * 0.7;
      ctx.strokeText(dims, cx, dy);
      ctx.fillStyle = '#4a4a46';
      ctx.fillText(dims, cx, dy);
      drawn = true;
      break;
    }
    if (!drawn) {
      const radius = clamp(Math.min(w, h) / 2 - 1, 6, 10);
      ctx.fillStyle = flagged.has(i) ? '#c62828' : '#173F35';
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${radius > 8 ? 11 : 9}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 0.5);
    }
  });

  // Overall dimension lines: width on top, length on the left.
  ctx.strokeStyle = '#555';
  ctx.fillStyle = '#333';
  ctx.lineWidth = 1;
  ctx.font = `600 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tick = (x, y) => { ctx.moveTo(x - 4, y + 4); ctx.lineTo(x + 4, y - 4); }; // architectural slash ticks
  const dimY = oy - 15;
  ctx.beginPath();
  ctx.moveTo(ox - 6, dimY); ctx.lineTo(ox + pw + 6, dimY);
  ctx.moveTo(ox, dimY - 6); ctx.lineTo(ox, oy - 3); ctx.moveTo(ox + pw, dimY - 6); ctx.lineTo(ox + pw, oy - 3);
  tick(ox, dimY); tick(ox + pw, dimY);
  ctx.stroke();
  const wLabel = `${W} ft`;
  const wlw = ctx.measureText(wLabel).width + 10;
  ctx.fillStyle = '#fbfaf6'; ctx.fillRect(ox + pw / 2 - wlw / 2, dimY - 8, wlw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(wLabel, ox + pw / 2, dimY);

  const dimX = ox - 20;
  ctx.beginPath();
  ctx.moveTo(dimX, oy - 6); ctx.lineTo(dimX, oy + ph + 6);
  ctx.moveTo(dimX - 6, oy); ctx.lineTo(ox - 3, oy); ctx.moveTo(dimX - 6, oy + ph); ctx.lineTo(ox - 3, oy + ph);
  tick(dimX, oy); tick(dimX, oy + ph);
  ctx.stroke();
  ctx.save();
  ctx.translate(dimX, oy + ph / 2);
  ctx.rotate(-Math.PI / 2);
  const lLabel = `${L} ft`;
  const llw = ctx.measureText(lLabel).width + 10;
  ctx.fillStyle = '#fbfaf6'; ctx.fillRect(-llw / 2, -8, llw, 16);
  ctx.fillStyle = '#333'; ctx.fillText(lLabel, 0, 0);
  ctx.restore();

  // Street at the front, with an entry arrow at the gate.
  const streetY = oy + ph + 10;
  ctx.fillStyle = '#6b6f72';
  ctx.fillRect(ox - 10, streetY, pw + 20, 24);
  ctx.strokeStyle = '#f4f1e6';
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ox - 6, streetY + 12); ctx.lineTo(ox + pw + 6, streetY + 12); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `bold 11px ${FONT}`;
  const streetLabel = 'STREET — FRONT';
  const slw = ctx.measureText(streetLabel).width + 12;
  ctx.fillStyle = '#6b6f72'; ctx.fillRect(ox + pw / 2 - slw / 2, streetY + 4, slw, 16);
  ctx.fillStyle = '#fff'; ctx.fillText(streetLabel, ox + pw / 2, streetY + 12);
  const gmx = (gx0 + gx1) / 2;
  ctx.fillStyle = '#173F35';
  ctx.beginPath(); ctx.moveTo(gmx, oy + ph - 2); ctx.lineTo(gmx - 6, oy + ph + 8); ctx.lineTo(gmx + 6, oy + ph + 8); ctx.closePath(); ctx.fill();
  ctx.font = `700 10px ${FONT}`;
  ctx.fillText('ENTRY', gmx, streetY + 34);

  // Scale bar (10 ft) at bottom-right.
  const barFt = W >= 40 ? 20 : 10;
  const barX = ox + pw - barFt * s, barY = streetY + 36;
  ctx.fillStyle = '#252A28';
  ctx.fillRect(barX, barY, (barFt / 2) * s, 4);
  ctx.strokeStyle = '#252A28';
  ctx.strokeRect(barX, barY, barFt * s, 4);
  ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('0', barX - 2, barY + 13);
  ctx.textAlign = 'right';
  ctx.fillText(`${barFt} ft`, barX + barFt * s + 2, barY + 13);

  if (opts.forExport) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#9a4a07';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText(DISCLAIMER, 20, ch - 50);
    ctx.fillStyle = '#5d5d5a';
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`Measurements are conceptual and require professional verification before construction. ${showFurniture ? FURNITURE_NOTE : ''}`, 20, ch - 28);
  }
  ctx.restore();
}

// Converts a click on the 2D canvas into a room selection.
function onPlanClick(event) {
  if (!state.layout || !planTransform) return;
  const rect = dom.planCanvas.getBoundingClientRect();
  const { ox, oy, s, L } = planTransform;
  const x = (event.clientX - rect.left - ox) / s;
  const y = L - (event.clientY - rect.top - oy) / s;
  const index = state.layout.rooms.findIndex((r) => x >= r.x_ft && x <= r.x_ft + r.width_ft && y >= r.y_ft && y <= r.y_ft + r.length_ft);
  selectRoom(index);
}


/* =====================================================================
   13. THREE.JS INITIALIZATION
   Three.js is loaded with dynamic import() so that a CDN failure only
   disables the 3D view; the 2D plan keeps working.
   ===================================================================== */

let THREE = null;
let OrbitControlsClass = null;
let PointerLockControlsClass = null;
let VRButtonModule = null;
let UNIT = null; // shared unit geometries, created once and never disposed

const three = {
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
const buildRes = { geometries: [], materials: [], textures: [] };

const pointerLockSupported = 'exitPointerLock' in document && !window.matchMedia('(pointer: coarse)').matches;

async function initialize3D() {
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
      dom.threeMessage.textContent = 'The 3D viewer could not be loaded (Three.js CDN unreachable or WebGL unavailable). The 2D plan, room schedule and exports still work. Check your connection and reload to try again.';
      dom.threeMessage.hidden = false;
      [dom.tabWalk, dom.tourBtn, dom.resetViewBtn].forEach((b) => { b.disabled = true; });
      return false;
    }
  })();
  return three.loading;
}

function qualitySettings() {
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

  new ResizeObserver(resize3D).observe(container);
  renderer.setAnimationLoop(animate); // ONE loop for the app lifetime (also drives WebXR)
  setupVR();
}

function resize3D() {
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


/* =====================================================================
   14. VISUALIZATION MATERIALS, THEMES AND PROCEDURAL TEXTURES
   Floor textures are drawn with the Canvas API (no downloaded assets),
   cached per theme and reused across rebuilds.
   ===================================================================== */

const TEX_FT = 4; // one texture tile covers 4 × 4 ft of floor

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

function regMat(m) { buildRes.materials.push(m); return m; }
function regGeo(g) { buildRes.geometries.push(g); return g; }

// All materials for one house build (disposed on the next rebuild; textures are cached).
function createMaterials(themeKey) {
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


/* =====================================================================
   15. FURNITURE FACTORIES (procedural, built from shared primitives)
   Every factory builds an item in its LOCAL frame: width along X,
   depth along Z, back at -d/2, front at +d/2, floor at y = 0.
   All sizes are in feet. Parts reuse the shared UNIT geometries.
   ===================================================================== */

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

function buildFurniture(M) {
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


/* =====================================================================
   16. 3D SCENE CONSTRUCTION AND ARCHITECTURAL DETAILS
   ===================================================================== */

const worldZ = (y) => -y; // JSON y (towards back) -> world -Z (see header comment)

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

function mergeIntervals(intervals) {
  const sorted = intervals.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  sorted.forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  });
  return out;
}

function subtractInterval(pieces, cutStart, cutEnd) {
  const out = [];
  pieces.forEach(([a, b]) => {
    if (cutEnd <= a + EPS || cutStart >= b - EPS) { out.push([a, b]); return; }
    if (cutStart > a + EPS) out.push([a, cutStart]);
    if (cutEnd < b - EPS) out.push([cutEnd, b]);
  });
  return out;
}

/**
 * buildWallSegments(layout)
 * Shared-wall builder used by BOTH the 2D plan and the 3D model.
 * Every enclosed room contributes its four edges as intervals on
 * horizontal (constant y) or vertical (constant x) lines. Intervals on the
 * same line are MERGED, so a wall shared by two rooms is built once (no
 * duplicate coplanar geometry, partial overlaps handled). Door openings of
 * all rooms are then cut out of the merged walls, so a door opens through
 * the shared wall for both neighbours. Open spaces get no walls; corridors
 * only get walls where they touch the plot boundary.
 * Returns { solids, headers, openings } in plot coordinates.
 */
function buildWallSegments(layout) {
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
  const lines = { h: new Map(), v: new Map() };
  const keyOf = (n) => (Math.round(n * 100) / 100).toFixed(2);
  const add = (o, line, a, b) => {
    const k = keyOf(line);
    if (!lines[o].has(k)) lines[o].set(k, { line: Number(k), intervals: [] });
    lines[o].get(k).intervals.push([a, b]);
  };
  const onBoundary = (o, line) => (o === 'h' ? (line <= EPS || line >= L - EPS) : (line <= EPS || line >= W - EPS));

  layout.rooms.forEach((r) => {
    if (OPEN_TYPES.has(r.type)) return;
    const x0 = r.x_ft, y0 = r.y_ft, x1 = r.x_ft + r.width_ft, y1 = r.y_ft + r.length_ft;
    const edges = [['h', y0, x0, x1], ['h', y1, x0, x1], ['v', x0, y0, y1], ['v', x1, y0, y1]];
    edges.forEach(([o, line, a, b]) => {
      if (r.type === 'corridor' && !onBoundary(o, line)) return;
      add(o, line, a, b);
    });
  });

  const openingsByLine = { h: new Map(), v: new Map() };
  layout.rooms.forEach((r) => {
    const seg = doorSegment(r);
    if (!seg) return;
    const k = keyOf(seg.line);
    if (!openingsByLine[seg.orientation].has(k)) openingsByLine[seg.orientation].set(k, []);
    openingsByLine[seg.orientation].get(k).push([seg.start, seg.end]);
  });

  const solids = [], headers = [];
  ['h', 'v'].forEach((o) => {
    lines[o].forEach(({ line, intervals }, k) => {
      const openings = mergeIntervals(openingsByLine[o].get(k) || []);
      mergeIntervals(intervals).forEach(([a, b]) => {
        let pieces = [[a, b]];
        openings.forEach(([s, e]) => {
          pieces = subtractInterval(pieces, s, e);
          const hs = Math.max(a, s), he = Math.min(b, e);
          if (he - hs > 0.1) headers.push({ orientation: o, line, start: hs, end: he });
        });
        pieces.forEach(([s, e]) => {
          if (e - s > 0.05) solids.push({ orientation: o, line, start: s, end: e, capStart: Math.abs(s - a) < EPS, capEnd: Math.abs(e - b) < EPS });
        });
      });
    });
  });
  return { solids, headers };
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
function buildHouseModel(opts = {}) {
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

  // Low boundary wall with a front gate opening and pillars.
  const gate = gateRange(layout);
  const boundary = [
    { orientation: 'h', line: 0, start: 0, end: gate.start, capStart: true, capEnd: false },
    { orientation: 'h', line: 0, start: gate.end, end: W, capStart: false, capEnd: true },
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


/* =====================================================================
   17. VISUALIZATION MODES, CAMERA, LABELS AND ROOM SELECTION
   These only change what is drawn — never the layout or areas.
   ===================================================================== */

function currentWallHeight() {
  const mode = three.walkMode ? 'full' : state.view.wallMode;
  return mode === 'full' ? WALL_HEIGHT : mode === 'low' ? LOW_WALL_HEIGHT : 0;
}

function applyWallMode() {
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

function setWallMode(mode) {
  state.view.wallMode = mode;
  applyWallMode();
}

function applyFurnitureVisibility() {
  dom.furnitureBtn.setAttribute('aria-pressed', String(state.view.furniture));
  if (three.furnitureGroup) three.furnitureGroup.visible = state.view.furniture;
}

function applyLabelVisibility() {
  dom.labelsBtn.setAttribute('aria-pressed', String(state.view.labels));
  if (three.labelsGroup) three.labelsGroup.visible = state.view.labels && !three.walkMode;
}

function applyFloorMode() {
  three.floorMeshes.forEach((f) => { f.material = state.view.colorCoded ? f.userData.codedMat : f.userData.realMat; });
}

function toggleFurniture() {
  state.view.furniture = !state.view.furniture;
  applyFurnitureVisibility();
  drawPlan();
}

function toggleLabels() {
  state.view.labels = !state.view.labels;
  applyLabelVisibility();
}

// Camera position that frames the whole plot, whatever its size or the viewport shape.
function overviewView(fromBack = false) {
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

function frameCamera(animated) {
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

function resetCameraView() {
  if (three.walkMode) return;
  frameCamera(true);
}

function tweenCamera(pos, target, duration = 1100) {
  three.tween = {
    fromPos: three.camera.position.clone(), toPos: pos.clone(),
    fromTarget: three.orbit.target.clone(), toTarget: target.clone(),
    start: performance.now(), duration
  };
}

// Elevated view looking into one room from the front-right (computed from room geometry).
function roomViewpoint(room) {
  const target = new THREE.Vector3(room.x_ft + room.width_ft / 2, 1, worldZ(room.y_ft + room.length_ft / 2));
  const dist = Math.max(room.width_ft, room.length_ft) * 1.15 + 9;
  const dir = new THREE.Vector3(0.42, 0.85, 0.55).normalize();
  return { pos: target.clone().addScaledVector(dir, dist), target };
}

function visitRoom(index) {
  const room = state.layout && state.layout.rooms[index];
  if (!room || !three.ready || three.walkMode) return;
  if (state.view.wallMode === 'full') setWallMode('low'); // easier to see inside from above
  const v = roomViewpoint(room);
  tweenCamera(v.pos, v.target);
}

function updateHighlight() {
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
function selectRoom(index) {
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

function hideRoomInfo() {
  dom.roomInfo.hidden = true;
}

function onScenePointerUp(event) {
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

async function showTab(tab) {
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

function applyQuality() {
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

function rebuildKeepingCamera() {
  if (!three.ready) return;
  if (state.activeTab === '3d') buildHouseModel({ keepCamera: true });
  else three.builtVersion = -1; // rebuild the next time the 3D view opens
}


/* =====================================================================
   18. FIRST-PERSON WALKTHROUGH (PointerLockControls + basic collision)
   ===================================================================== */

async function requestWalkMode() {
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

function enterWalkMode() {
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

function onPointerLock() {
  three.walkMode = true;
  three.lastWalkRoom = '';
  dom.walkOverlay.hidden = true;
  dom.walkHud.hidden = false;
  hideRoomInfo();
  applyWallMode();       // full-height walls while walking
  applyLabelVisibility(); // floating labels hidden while walking
}

function clearKeys() {
  three.keys.forward = three.keys.back = three.keys.left = three.keys.right = false;
}

function exitWalkMode() {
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

function updateWalk(dt) {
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

function onKey(event, down) {
  if (!three.walkMode || isTypingTarget(event.target)) return;
  if (down && event.code === 'KeyR') { placeWalkCamera(); return; } // return to entrance
  const action = KEY_MAP[event.code];
  if (!action) return;
  three.keys[action] = down;
  event.preventDefault();
}


/* =====================================================================
   19. GUIDED CAMERA TOUR (aerial room-by-room views, no extra API call)
   The camera glides between elevated viewpoints computed from each
   room's geometry. It looks into rooms from above (low walls); it does
   not pretend to walk through walls.
   ===================================================================== */

const TOUR_ORDER = ['carporch', 'lawn', 'drawing', 'lounge', 'kitchen', 'bedroom', 'bathroom', 'store'];

function buildTourStops() {
  const layout = state.layout;
  const gate = gateRange(layout);
  const gx = (gate.start + gate.end) / 2;
  const W = layout.plot.width_ft, L = layout.plot.length_ft;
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

async function startTour() {
  if (!state.layout) return;
  if (state.activeTab !== '3d') await showTab('3d');
  if (!three.ready || three.walkMode) return;
  three.tour = { stops: buildTourStops(), index: 0, savedWallMode: state.view.wallMode, timer: null };
  if (state.view.wallMode === 'full') setWallMode('low');
  three.orbit.autoRotate = false;
  dom.tourBar.hidden = false;
  goToStop(0);
}

function goToStop(i) {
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

function toggleTourPlay() {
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

function endTour() {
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


/* =====================================================================
   20. OPTIONAL VR (experimental, WebXR via Three.js VRButton)
   ===================================================================== */

function setupVR() {
  if (!VRButtonModule || !navigator.xr) {
    dom.vrNote.textContent = 'VR (experimental): not supported in this browser/device.';
    return;
  }
  navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
    if (!supported) {
      dom.vrNote.textContent = 'VR (experimental) needs a WebXR headset and browser (HTTPS or localhost).';
      return;
    }
    three.renderer.xr.enabled = true;
    // The real VRButton stays in a hidden holder; our labelled button forwards the click.
    const vrButton = VRButtonModule.VRButton.createButton(three.renderer);
    dom.vrButtonHolder.appendChild(vrButton);
    dom.vrBtn.hidden = false;
    dom.vrBtn.addEventListener('click', () => vrButton.click());
    dom.vrNote.textContent = 'Untested on headsets by the team.';
  }).catch(() => {
    dom.vrNote.textContent = 'VR (experimental): support check failed.';
  });
}


/* =====================================================================
   21. OPTIONAL AI EDITING AND COST ESTIMATION
   ===================================================================== */

async function editLayout(event) {
  event.preventDefault();
  if (state.busy) return;
  clearMessage(dom.editMessage);
  const request = dom.editInput.value.trim();
  if (!state.layout) { showMessage(dom.editMessage, 'Load the sample or generate a layout first.', 'error'); return; }
  if (!request) { showMessage(dom.editMessage, 'Type the change you want, e.g. “Make the kitchen bigger”.', 'error'); return; }
  if (request.length > MAX_EDIT_CHARS) { showMessage(dom.editMessage, `Please keep edits under ${MAX_EDIT_CHARS} characters.`, 'error'); return; }
  if (!state.apiKey) {
    setStatus('keyRequired');
    showMessage(dom.editMessage, 'AI editing needs a Gemini API key. Add one in Settings.', 'error');
    return;
  }

  const snapshot = { validation: state.validation, source: state.source, model: state.modelUsed };
  const plot = state.layout.plot; // the original fixed plot
  const req = beginRequest('Applying your change…', 'edit');
  if (!req) return;
  showMessage(dom.editMessage, 'Sending the current layout and your change to Google Gemini…', 'info');
  try {
    const { layout: raw, model } = await callGemini(buildEditPrompt(plot, state.layout, request), req.signal);
    if (!isCurrent(req.id)) return;
    const result = validateLayout(raw, { width: plot.width_ft, length: plot.length_ft });
    if (!result.renderable) {
      throw apiError('geometry', 'The edited layout could not be used because of geometry problems. The previous layout has been kept.', { diag: result.errors.join('\n') });
    }
    state.previous = snapshot;
    applyLayout(result, 'ai-edit', model);
    setStatus('generated');
    dom.editInput.value = '';
    showMessage(dom.editMessage, result.errors.length
      ? `Edit applied, but the new layout has ${result.errors.length} issue(s) — see Validation. You can Undo.`
      : 'Edit applied and validated. You can Undo if you prefer the previous layout.', result.errors.length ? 'error' : 'ok');
  } catch (err) {
    if (!isCurrent(req.id)) return;
    setStatus('error');
    showError(dom.editMessage, err);
  } finally {
    endRequest(req.id);
  }
}

function undoEdit() {
  if (!state.previous || state.busy) return;
  const prev = state.previous;
  state.previous = null;
  applyLayout(prev.validation, prev.source, prev.model);
  setPlotInputs(prev.validation.layout.plot.width_ft, prev.validation.layout.plot.length_ft);
  showMessage(dom.editMessage, 'Previous layout restored.', 'info');
}

function updateCost() {
  const raw = dom.rateInput.value.trim();
  dom.costResult.className = 'cost-result';
  if (!state.layout) { dom.costResult.textContent = 'Load or generate a layout first.'; return; }
  if (raw === '') { dom.costResult.textContent = 'Enter your own rate to see a rough estimate.'; return; }
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate < 0) {
    dom.costResult.textContent = 'Please enter a valid, non-negative rate.';
    dom.costResult.className = 'cost-result msg-error';
    return;
  }
  if (state.validation.overlaps.length) {
    dom.costResult.textContent = 'Estimate disabled: the layout has overlapping rooms, so its area is unreliable.';
    dom.costResult.className = 'cost-result msg-error';
    return;
  }
  const { covered } = calculateAreas(state.layout, state.validation.overlaps);
  const formatted = new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 0 }).format(covered * rate);
  dom.costResult.textContent = `≈ ${formatted} (${fmtArea(covered)} covered × PKR ${rate.toLocaleString('en-US')}/sq ft)`;
}


/* =====================================================================
   22. EXPORT FUNCTIONALITY
   ===================================================================== */

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadPlan() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const W = state.layout.plot.width_ft, L = state.layout.plot.length_ft;
  const width = 1400;
  const planW = width - 84;
  const height = Math.round(clamp(78 + 60 + 30 + planW * (L / W) + 112, 700, 2600));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawFloorPlan(canvas.getContext('2d'), width, height, { forExport: true });
  drawPlan(); // restore the on-screen hit-test transform
  canvas.toBlob((blob) => { if (blob) triggerDownload(blob, 'naqsha-concept-plan.png'); }, 'image/png');
}

// Exports { layout, metadata }. "layout" is exactly the shared schema; no keys or personal data.
function downloadLayoutJson() {
  if (!state.layout) { showMessage(dom.formMessage, 'Nothing to download yet.', 'error'); return; }
  const data = {
    layout: state.layout,
    metadata: {
      app: 'Naqsha',
      source: state.source === 'sample' ? 'sample (not AI-generated)' : state.source === 'ai-edit' ? 'AI-edited (Google Gemini)' : 'AI-generated (Google Gemini)',
      model: state.source === 'sample' ? null : state.modelUsed,
      exported_at: new Date().toISOString(),
      needs_revision: state.validation.needsRevision,
      validation_errors: state.validation.errors,
      validation_warnings: state.validation.warnings,
      units: 'feet; origin = front-left plot corner; y increases away from the street',
      disclaimer: `${DISCLAIMER} Measurements are conceptual and require professional verification. ${FURNITURE_NOTE}`
    }
  };
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'naqsha-layout.json');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (dom.workspace.requestFullscreen) dom.workspace.requestFullscreen().catch(() => {});
}


/* =====================================================================
   23. EVENT LISTENERS AND INITIALIZATION
   ===================================================================== */

function bindEvents() {
  // Plot inputs and presets.
  document.querySelectorAll('.preset').forEach((btn) => {
    btn.addEventListener('click', () => setPlotInputs(Number(btn.dataset.width), Number(btn.dataset.length)));
  });
  dom.plotWidth.addEventListener('input', updatePlotArea);
  dom.plotLength.addEventListener('input', updatePlotArea);

  // Requirements and examples (examples never call the API).
  dom.requirements.addEventListener('input', updateCharCount);
  document.querySelectorAll('.example').forEach((btn) => {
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
  dom.themeSelect.addEventListener('change', () => { state.view.theme = dom.themeSelect.value; rebuildKeepingCamera(); });
  dom.qualitySelect.addEventListener('change', () => { state.view.quality = dom.qualitySelect.value; applyQuality(); });
  dom.colorCodedToggle.addEventListener('change', () => { state.view.colorCoded = dom.colorCodedToggle.checked; applyFloorMode(); });
  dom.autoRotateToggle.addEventListener('change', () => {
    state.view.autoRotate = dom.autoRotateToggle.checked;
    if (three.orbit && !three.tour && !three.walkMode) three.orbit.autoRotate = state.view.autoRotate;
  });
  // Close dropdown panels when clicking elsewhere.
  document.addEventListener('click', (e) => {
    [dom.downloadMenu, dom.viewOptions].forEach((menu) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  });

  // Room info card, 2D selection.
  dom.planCanvas.addEventListener('click', onPlanClick);
  dom.closeRoomInfoBtn.addEventListener('click', () => selectRoom(-1));
  dom.visitRoomBtn.addEventListener('click', () => visitRoom(state.selectedRoom));

  // Walkthrough.
  dom.walkStartBtn.addEventListener('click', enterWalkMode);
  dom.walkCancelBtn.addEventListener('click', () => { dom.walkOverlay.hidden = true; exitWalkMode(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.settingsModal.hidden) closeSettings();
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
  document.querySelectorAll('.edit-example').forEach((btn) => {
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
