// <bed-button> : one remote button. Hold buttons run while pressed; presets fire on tap.
// No shadow DOM on purpose, so themes can style it.
import * as settings from '../settings.js';

export class BedButton extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.setAttribute('role', 'button');
    this.tabIndex = 0;
    this.textContent = this.getAttribute('label');

    const buzz = ms => { if (settings.get().vibrate && navigator.vibrate) navigator.vibrate(ms); };
    const fire = (name) => this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { id: this.id } }));

    if (this.getAttribute('kind') === 'hold') {
      const end = () => {
        if (!this.classList.contains('held')) return;
        this.classList.remove('held');
        fire('bed-release');
      };
      this.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.setPointerCapture?.(e.pointerId);
        this.classList.add('held');
        buzz(20);
        fire('bed-hold');
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => this.addEventListener(ev, end));
    } else {
      this.addEventListener('click', () => { buzz(30); fire('bed-preset'); });
    }
    this.addEventListener('contextmenu', e => e.preventDefault());
  }
}
customElements.define('bed-button', BedButton);
