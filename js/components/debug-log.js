// <debug-log> : rolling log of connection events and every frame sent.
export class DebugLog extends HTMLElement {
  connectedCallback() {
    this.lines = this.lines || [];
    this.render();
  }
  attach(link) {
    link.addEventListener('log', e => this.add(e.detail));
  }
  add({ msg, level, t }) {
    this.lines.push({ msg, level, t });
    if (this.lines.length > 300) this.lines.shift();
    if (this.isConnected) this.render();
  }
  clear() { this.lines = []; this.render(); }
  text() {
    return this.lines.map(l => `${l.t.toLocaleTimeString()} [${l.level}] ${l.msg}`).join('\n');
  }
  render() {
    this.innerHTML = '';
    for (const l of this.lines.slice(-150)) {
      const div = document.createElement('div');
      div.className = 'log-line log-' + l.level;
      div.textContent = `${l.t.toLocaleTimeString()}  ${l.msg}`;
      this.appendChild(div);
    }
    this.scrollTop = this.scrollHeight;
  }
}
customElements.define('debug-log', DebugLog);
