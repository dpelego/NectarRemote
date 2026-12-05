// Connection + command loop. Two modes: 'real' (Web Bluetooth) and 'demo' (fake bed).
// Motion state is published as a 'motion' event: detail = null | { id, kind: 'move' | 'preset' }.
import { SERVICE, WRITE_CHAR, REPEAT_MS, PRESET_MS, STOP, frame, toHex, describeFrame, describeCode } from './commands.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class BedLink extends EventTarget {
  constructor() {
    super();
    this.mode = 'real';
    this.device = null;
    this.char = null;
    this.streamToken = 0;
    this.safetyTimer = null;
    this.presetTimer = null;
    this.maxMoveMs = 20000;     // safety cut-off for a running movement
    this.presetShowMs = 30000;  // how long a preset counts as "moving" (base finishes it on its own)
    this.active = null;
    this.queue = Promise.resolve();
    this.autoReconnect = true;
    this.presetStop = 'repeat';  // how STOP interrupts a running preset (see Debug → Stop tester)
    this.lastPreset = 0;
    this._manual = false;
    // coming back to the app (screen on, tab visible) → reconnect if the link dropped
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this._maybeReconnect(); });
  }

  // ---------- known beds (this phone's list, with local nicknames) ----------
  // stored as [{ id, name, nick }]; id is Chrome's per-site device id, name comes from the base
  get beds() { try { return JSON.parse(localStorage.getItem('bed.beds')) || []; } catch { return []; } }
  _saveBeds(list) { localStorage.setItem('bed.beds', JSON.stringify(list)); this.dispatchEvent(new Event('beds')); }
  get activeId() { return localStorage.getItem('bed.deviceId'); }
  nameOf(id, fallback = 'bed') { const b = this.beds.find(x => x.id === id); return b?.nick || b?.name || fallback; }
  rename(id, nick) { this._saveBeds(this.beds.map(b => (b.id === id ? { ...b, nick: nick.trim() } : b))); }
  _remember(dev) {
    const list = this.beds, i = list.findIndex(b => b.id === dev.id);
    if (i < 0) list.push({ id: dev.id, name: dev.name || 'OKIN', nick: '' }); else list[i].name = dev.name || list[i].name;
    this._saveBeds(list);
  }
  async forget(id) {
    if (this.device?.id === id) await this.disconnect();
    try { (await navigator.bluetooth?.getDevices?.())?.find(d => d.id === id)?.forget?.(); } catch {}
    if (this.activeId === id) localStorage.removeItem('bed.deviceId');
    this._saveBeds(this.beds.filter(b => b.id !== id));
  }
  // Switch to another known bed. Needs getDevices() (the Chrome flag); otherwise falls back to the picker.
  async use(id) {
    if (this.device?.id === id && this.char) return true;
    if (this.device) await this.disconnect();
    localStorage.setItem('bed.deviceId', id);
    const dev = (await navigator.bluetooth?.getDevices?.())?.find(d => d.id === id);
    if (!dev) return this.connect({ pick: true });
    await this._waitForAdvert(dev);
    return this._connectDevice(dev);
  }

  get connected() { return this.mode === 'demo' ? !!this._demoConnected : !!this.char; }

  log(msg, level = 'info') { this.dispatchEvent(new CustomEvent('log', { detail: { msg, level, t: new Date() } })); }
  status(text) { this.dispatchEvent(new CustomEvent('status', { detail: text })); }
  _need(retry, id) { this.dispatchEvent(new CustomEvent('need-connection', { detail: { retry, id } })); }
  _setActive(a) { this.active = a; this.dispatchEvent(new CustomEvent('motion', { detail: a })); }

  // ---------- connecting ----------
  async connect({ pick = false, auto = false } = {}) {
    if (this.mode === 'demo') {
      this._demoConnected = true;
      this.status('Connected: Demo bed');
      this.log('Demo bed connected');
      return true;
    }
    if (!navigator.bluetooth) {
      this.status('This browser has no Web Bluetooth. Use Chrome on Android.');
      this.log('navigator.bluetooth missing', 'error');
      return false;
    }
    try {
      let dev = null;
      if (!pick) dev = await this._rememberedDevice();
      if (dev) await this._waitForAdvert(dev);   // a remembered device from a fresh launch may need to be seen first
      if (!dev && auto) { this.status('Not connected — tap Connect'); return false; }  // picker needs a tap
      if (!dev) {
        this.status('Pick your bed...');
        dev = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'OKIN' }], optionalServices: [SERVICE] });
      }
      return await this._connectDevice(dev);
    } catch (e) {
      this.status('Not connected');
      this.log('Connect failed: ' + e.message, 'error');
      return false;
    }
  }

  // Chrome can refuse gatt.connect() on a device restored by getDevices() until it has heard it advertise.
  async _waitForAdvert(dev, ms = 4000) {
    if (!dev.watchAdvertisements || dev.gatt.connected) return;
    const ctl = new AbortController();
    try {
      await new Promise(resolve => {
        const t = setTimeout(resolve, ms);
        dev.addEventListener('advertisementreceived', () => { clearTimeout(t); resolve(); }, { once: true });
        dev.watchAdvertisements({ signal: ctl.signal }).catch(e => { this.log('watchAdvertisements: ' + e.message, 'warn'); clearTimeout(t); resolve(); });
      });
    } finally { ctl.abort(); }
  }

  async _rememberedDevice() {
    if (!navigator.bluetooth.getDevices) { this.log('getDevices() not available; using picker'); return null; }
    const id = localStorage.getItem('bed.deviceId');
    const devices = await navigator.bluetooth.getDevices();
    const dev = devices.find(d => d.id === id) || null;
    this.log(dev ? `Remembered bed: ${this.nameOf(dev.id, dev.name)}` : 'No remembered bed');
    return dev;
  }

  async _connectDevice(dev, tries = 3) {
    if (this.device && this.device !== dev && this.char) await this.disconnect();
    this.device = dev;
    localStorage.setItem('bed.deviceId', dev.id);
    this._remember(dev);
    this._manual = false;
    const name = this.nameOf(dev.id, dev.name);
    dev.addEventListener('gattserverdisconnected', () => {
      if (this.device !== dev) return;   // an old bed we switched away from
      this.char = null;
      this._halt();
      this.status('Disconnected');
      this.log('Bed disconnected', 'warn');
      if (this.autoReconnect) this._maybeReconnect(); else if (!this._manual) this.dispatchEvent(new CustomEvent('lost'));
    }, { once: true });

    for (let attempt = 1; attempt <= tries; attempt++) {
      try {
        this.status(`Connecting to ${name} (try ${attempt})...`);
        const server = await dev.gatt.connect();
        const svc = await server.getPrimaryService(SERVICE);
        this.char = await svc.getCharacteristic(WRITE_CHAR);
        this.status(`Connected: ${name}`);
        this.log(`Connected to ${name} (${dev.name})`);
        return true;
      } catch (e) {
        this.log(`Attempt ${attempt} failed: ${e.message}`, 'warn');
        await sleep(800);
      }
    }
    this.status('Could not connect. See Settings → Pair a bed.');
    return false;
  }

  // Reconnect to the bed we already have (no picker needed), backing off 1 s, 2 s, 4 s, 8 s.
  async _maybeReconnect() {
    if (this.mode !== 'real' || this.char || !this.device || this._manual || !this.autoReconnect || this._reconnecting) return;
    this._reconnecting = true;
    for (const wait of [1000, 2000, 4000, 8000]) {
      await sleep(wait);
      if (this.char || this._manual) break;
      this.log('Reconnecting...');
      if (await this._connectDevice(this.device, 1)) break;
    }
    this._reconnecting = false;
    if (!this.char && !this._manual) this.dispatchEvent(new CustomEvent('lost'));
  }

  async disconnect() {
    this._manual = true;
    await this.stop();
    if (this.mode === 'demo') { this._demoConnected = false; this.status('Not connected'); return; }
    this.device?.gatt?.disconnect();
    this.char = null;
    this.status('Not connected');
  }

  // ---------- writing ----------
  _write(bytes) {
    this.queue = this.queue.then(async () => {
      const line = `→ ${describeFrame(bytes)}  ${toHex(bytes)}`;
      if (this.mode === 'demo') { this.log(line, 'tx'); await sleep(20); return; }
      if (!this.char) throw new Error('Not connected');
      await this.char.writeValueWithResponse(bytes);
      this.log(line, 'tx');
    }).catch(e => this.log('Write failed: ' + e.message, 'error'));
    return this.queue;
  }

  // Send `bytes` back-to-back every REPEAT_MS until cancelled.
  async _stream(bytes) {
    const token = ++this.streamToken;
    while (token === this.streamToken) {
      const t0 = performance.now();
      await this._write(bytes);
      const wait = REPEAT_MS - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
    }
  }

  _halt() {   // stop streaming and clear state, no frames sent
    this.streamToken++;
    clearTimeout(this.safetyTimer);
    clearTimeout(this.presetTimer);
    if (this.active) this._setActive(null);
  }

  async _sendStop() {
    const stop = frame(STOP);
    await sleep(REPEAT_MS); await this._write(stop);
    await sleep(REPEAT_MS); await this._write(stop);
  }

  // Start a movement that runs until stop() or the safety cut-off.
  start(id, code) {
    if (!this.connected) { this._need(() => this.start(id, code), id); return; }
    this._halt();
    this.log(`▶ ${describeCode(code)} (until stopped)`);
    this._setActive({ id, kind: 'move' });
    this._stream(frame(code));
    this.safetyTimer = setTimeout(() => { this.log('Safety cut-off: stopping', 'warn'); this.stop(); }, this.maxMoveMs);
  }

  async stop() {
    if (!this.connected) { this._halt(); return; }
    const wasPreset = this.active?.kind === 'preset';
    this.log(wasPreset ? `■ STOP pressed during a preset (method: ${this.presetStop})` : '■ STOP');
    this._halt();
    if (wasPreset) await this._interrupt(this.presetStop);
    await this._sendStop();
  }

  // Ways to interrupt a preset the base is driving on its own. Which one works is found with Debug → Stop tester.
  static STOP_METHODS = {
    zeros:    { label: 'Stop frames for 1 s', code: () => STOP, ms: 1000 },
    repeat:   { label: 'Send the same preset again', code: l => l.lastPreset, ms: 500 },
    headdown: { label: 'Short Head down tap', code: () => 0x02, ms: 300 },
    headup:   { label: 'Short Head up tap', code: () => 0x01, ms: 300 },
    footdown: { label: 'Short Foot down tap', code: () => 0x08, ms: 300 },
  };
  async _interrupt(method) {
    const m = BedLink.STOP_METHODS[method] || BedLink.STOP_METHODS.zeros;
    const token = this.streamToken + 1;
    this._stream(frame(m.code(this)));
    await sleep(m.ms);
    if (token === this.streamToken) this.streamToken++;
  }
  // Debug: try one interrupt method right now (start a preset first).
  async tryStop(method) {
    if (!this.connected) { this._need(null, 'debug'); return; }
    this.log(`■ Stop test: ${BedLink.STOP_METHODS[method].label}`);
    this._halt();
    await this._interrupt(method);
    await this._sendStop();
  }

  // One-shot preset: stream 500 ms like the official app, then the base finishes the move itself.
  async preset(id, code) {
    if (!this.connected) { this._need(() => this.preset(id, code), id); return; }
    this._halt();
    this.log(`▶ ${describeCode(code)} (preset; the bed finishes it on its own)`);
    this.lastPreset = code;
    this._setActive({ id, kind: 'preset' });
    const token = this.streamToken + 1;
    this._stream(frame(code));
    await sleep(PRESET_MS);
    if (token !== this.streamToken) return;   // interrupted
    this.streamToken++;
    await this._sendStop();
    if (this.active?.id === id) this.presetTimer = setTimeout(() => this._setActive(null), this.presetShowMs);
  }

  // Stream a command for 500 ms then stop, without counting as movement (used for saving positions).
  async burst(code) {
    if (!this.connected) { this._need(null, 'save'); return false; }
    this._halt();
    this.log(`▶ ${describeCode(code)}`);
    this._stream(frame(code));
    await sleep(PRESET_MS);
    this.streamToken++;
    await this._sendStop();
    return true;
  }

  async raw(bytes) {
    if (!this.connected) { this._need(() => this.raw(bytes), 'raw'); return; }
    await this._write(bytes);
  }
}
