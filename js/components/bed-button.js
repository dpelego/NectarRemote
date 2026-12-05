// <bed-button> : one remote button. Emits:
//   'bed-toggle'  (toggle mode tap on a movement button)
//   'bed-start' / 'bed-end'  (hold mode press / release)
//   'bed-preset'  (tap on a preset)
// No shadow DOM, so themes can style it.
import * as settings from '../settings.js';

export class BedButton extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.setAttribute('role', 'button');
    this.tabIndex = 0;
    if (!this.childElementCount) this.textContent = this.getAttribute('label');

    const buzz = ms => { if (settings.get().vibrate && navigator.vibrate) navigator.vibrate(ms); };
    const fire = name => this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { id: this.dataset.id } }));
    const isPreset = () => this.getAttribute('kind') === 'preset';
    const holdMode = () => settings.get().moveMode === 'hold';

    this.addEventListener('pointerdown', e => {
      if (isPreset() || !holdMode()) return;
      e.preventDefault();
      this.setPointerCapture?.(e.pointerId);
      this._holding = true;
      buzz(20);
      fire('bed-start');
    });
    const end = () => { if (this._holding) { this._holding = false; fire('bed-end'); } };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => this.addEventListener(ev, end));

    this.addEventListener('click', () => {
      if (isPreset()) { buzz(30); fire('bed-preset'); return; }
      if (!holdMode()) { buzz(25); fire('bed-toggle'); }
    });
    this.addEventListener('contextmenu', e => e.preventDefault());
  }
}
customElements.define('bed-button', BedButton);
