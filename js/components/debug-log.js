// <debug-log> : rolling log of connection events and every frame sent.
const pad = n => String(n).padStart(2, '0');
const stamp = t => `${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}.${Math.floor(t.getMilliseconds() / 100)}`;

export class DebugLog extends HTMLElement {
  connectedCallback() {
    this.lines = this.lines || [];
    this.render();
  }
  attach(link) {
    link.addEventListener('log', e => this.add(e.detail));
  }
  add({ msg, level, t }) {
    const last = this.lines[this.lines.length - 1];
    if (last && last.msg === msg && last.level === level) { last.n = (last.n || 1) + 1; last.end = t; if (this.isConnected) this.render(); return; }
    this.lines.push({ msg, level, t });
    if (this.lines.length > 300) this.lines.shift();
    if (this.isConnected) this.render();
  }
  clear() { this.lines = []; this.render(); }
  text() {
    return this.lines.map(l => `${stamp(l.t)} [${l.level}] ${l.msg}${l.n ? ` ×${l.n} (until ${stamp(l.end)})` : ''}`).join('\n');
  }
  render() {
    this.innerHTML = '';
    for (const l of this.lines.slice(-150)) {
      const div = document.createElement('div');
      div.className = 'log-line log-' + l.level;
      div.textContent = `${stamp(l.t)}  ${l.msg}${l.n ? `  ×${l.n}` : ''}`;
      this.appendChild(div);
    }
    this.scrollTop = this.scrollHeight;
  }
}
customElements.define('debug-log', DebugLog);
