/* Optional VR entry point (WebXR through the Three.js VRButton). */

import { dom } from '../ui/dom';
import { VRButtonModule, three } from './runtime';

export function setupVR() {
  const xr = /** @type {any} */ (navigator).xr;
  if (!VRButtonModule || !xr) {
    dom.vrNote.textContent = 'VR (experimental): not supported in this browser/device.';
    return;
  }
  xr.isSessionSupported('immersive-vr').then((supported) => {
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
    dom.vrNote.textContent = 'Not properly supported yet: rooms will look about three times too large. Untested on headsets.';
  }).catch(() => {
    dom.vrNote.textContent = 'VR (experimental): support check failed.';
  });
}
