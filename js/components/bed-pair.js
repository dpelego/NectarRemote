// <bed-pair> : one control for a motor's up + down (rocker or spring slider).
// Emits the same events as <bed-button> with the direction's button id:
//   toggle mode → 'bed-toggle'; hold mode → 'bed-start' / 'bed-end'.
// The app sets data-state = 'up' | 'down' | '' from the bed's motion state.
import * as settings from '../settings.js';

export class BedPair extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    const { up, down, label, icon, layout } = this.dataset;
    const ico = icon ? `<span class="ico">${icon}</span>` : '';
    this.classList.add('pair', 'pair-' + layout);
    this.innerHTML = layout === 'rocker'
      ? `<div class="rk-face"><span class="rk-up">▲</span><span class="rk-mid">${ico}<span class="lbl">${label}</span></span><span class="rk-down">▼</span></div>`
      : `<span class="sl-cap">▲</span><div class="sl-track"><div class="sl-thumb">${ico}<span class="lbl">${label}</span></div></div><span class="sl-cap">▼</span>`;

    const hold = () => settings.get().moveMode === 'hold';
    const buzz = ms => { if (settings.get().vibrate) navigator.vibrate?.(ms); };
    const fire = (name, id) => this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { id } }));
    this.addEventListener('contextmenu', e => e.preventDefault());

    if (layout === 'rocker') {
      const half = e => { const r = this.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? up : down; };
      this.addEventListener('pointerdown', e => {
        e.preventDefault(); this.setPointerCapture?.(e.pointerId); buzz(20);
        const id = half(e);
        if (hold()) { this._holding = true; this.dataset.state = id === up ? 'up' : 'down'; fire('bed-start', id); }
        else fire('bed-toggle', id);
      });
      const end = () => { if (this._holding) { this._holding = false; fire('bed-end'); } };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => this.addEventListener(ev, end));
      return;
    }

    // spring slider
    const track = this.querySelector('.sl-track'), thumb = this.querySelector('.sl-thumb');
    let dragging = false, startY = 0, zone = '';
    const zoneOf = dy => { const reach = (track.clientHeight - thumb.offsetHeight) / 2; return dy < -reach * .5 ? 'up' : dy > reach * .5 ? 'down' : ''; };
    track.addEventListener('pointerdown', e => {
      e.preventDefault(); track.setPointerCapture(e.pointerId); dragging = true; startY = e.clientY;
      zone = this.dataset.state || ''; this.classList.add('dragging');
    });
    track.addEventListener('pointermove', e => {
      if (!dragging) return;
      const reach = (track.clientHeight - thumb.offsetHeight) / 2;
      const base = this.dataset.state === 'up' ? -reach : this.dataset.state === 'down' ? reach : 0;
      const dy = Math.max(-reach, Math.min(reach, base + e.clientY - startY));
      thumb.style.transform = `translateY(${dy}px)`;
      const z = zoneOf(dy);
      if (hold() && z !== zone) {
        zone = z; buzz(15);
        if (z) fire('bed-start', z === 'up' ? up : down); else fire('bed-end');
      }
      this._dy = dy;
    });
    const release = () => {
      if (!dragging) return;
      dragging = false; this.classList.remove('dragging'); thumb.style.transform = '';
      const z = zoneOf(this._dy ?? 0); this._dy = 0;
      if (hold()) { if (zone) fire('bed-end'); zone = ''; return; }
      const cur = this.dataset.state || '';
      if (z && z !== cur) { buzz(20); fire('bed-toggle', z === 'up' ? up : down); }   // latch at the end it was pushed to
      else if (!z && cur) { buzz(20); fire('bed-toggle', cur === 'up' ? up : down); } // back to centre / tap → stop
    };
    ['pointerup', 'pointercancel'].forEach(ev => track.addEventListener(ev, release));
  }
}
customElements.define('bed-pair', BedPair);
