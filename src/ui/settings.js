/* API key and model settings. The key lives in memory; it is written to localStorage
   only if the user ticks "Remember". It is sent only in the x-goog-api-key header and
   is never put in a URL, logged, exported or shown in messages. */

import { state } from '../state';
import { ai } from '../ai';
import { hideSecret } from '../ai/provider';
import { dom, showMessage, clearMessage } from './dom';
import { setKeyStatus } from './status';

const STORAGE_KEY = 'naqsha_gemini_api_key';
const MODEL_PREF_KEY = 'naqsha_preferred_model'; // not a secret: just a model name

export function loadStoredKey() {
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

export function openSettings() {
  dom.apiKeyInput.value = '';
  dom.apiKeyInput.type = 'password';
  dom.toggleKeyBtn.textContent = 'Show';
  dom.toggleKeyBtn.setAttribute('aria-pressed', 'false');
  dom.apiKeyInput.placeholder = state.apiKey ? 'A key is configured (hidden). Paste a new one to replace it.' : 'Paste your key here';
  clearMessage(dom.keyMessage);
  dom.settingsModal.showModal(); // native dialog: keeps keyboard focus inside, Escape closes
  dom.apiKeyInput.focus();
}

export function closeSettings() {
  dom.settingsModal.close();
}

/** Runs however the dialog was closed (button, Escape or outside click). */
export function onSettingsClosed() {
  dom.apiKeyInput.value = '';
  dom.settingsBtn.focus();
}

export function saveKey() {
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

export function removeKey() {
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
export async function testKey() {
  const key = dom.apiKeyInput.value.trim() || state.apiKey;
  if (!key) { showMessage(dom.keyMessage, 'Paste a key first.', 'error'); return; }
  dom.testKeyBtn.disabled = true;
  showMessage(dom.keyMessage, 'Testing key with the Gemini API…', 'info');
  try {
    await ai.testKey(key);
    showMessage(dom.keyMessage, 'Key accepted by the Gemini API. Click “Save key” if you have not yet.', 'ok');
  } catch (err) {
    showMessage(dom.keyMessage, hideSecret(err.message, key), 'error');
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
export async function findModels() {
  if (!state.apiKey) { showMessage(dom.modelMessage, 'Save an API key first.', 'error'); return; }
  dom.findModelsBtn.disabled = true;
  showMessage(dom.modelMessage, 'Asking Gemini which models this key can use…', 'info');
  try {
    const names = await ai.listModels();
    names.forEach(addModelOption);
    showMessage(dom.modelMessage, names.length
      ? `Found ${names.length} Flash model(s) for this key. Choosing one is optional — if it fails, Naqsha falls back to ${ai.defaultModels.join(' and ')}.`
      : 'No Flash models were listed for this key. Automatic mode will still try the default models.', names.length ? 'ok' : 'info');
  } catch (err) {
    showMessage(dom.modelMessage, hideSecret(err.message, state.apiKey), 'error');
  } finally {
    dom.findModelsBtn.disabled = false;
  }
}

export function onModelChange() {
  state.preferredModel = dom.modelSelect.value;
  state.workingModel = '';
  try {
    if (state.preferredModel) localStorage.setItem(MODEL_PREF_KEY, state.preferredModel);
    else localStorage.removeItem(MODEL_PREF_KEY);
  } catch (err) { /* ignore */ }
  showMessage(dom.modelMessage, state.preferredModel
    ? `Will try ${state.preferredModel} first, then the default models.`
    : `Automatic: ${ai.defaultModels.join(', then ')}.`, 'info');
}
