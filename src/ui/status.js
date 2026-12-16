/* Header status pill. */

import { state } from '../state';
import { dom } from './dom';

const STATUS = {
  keyRequired: ['API key required', 'warn'],
  keyConfigured: ['API key configured', 'neutral'],
  generating: ['Generating…', 'busy'],
  review: ['Review changes', 'warn'],
  generated: ['AI layout generated', 'ok'],
  sample: ['Sample mode', 'sample'],
  cancelled: ['Generation cancelled', 'warn'],
  error: ['API error', 'error']
};

export function setStatus(key) {
  const [text, cls] = STATUS[key];
  dom.aiStatus.textContent = text;
  dom.aiStatus.className = `status-pill status-${cls}`;
}

export function setKeyStatus() {
  setStatus(state.apiKey ? 'keyConfigured' : 'keyRequired');
}
