// Connection + command loop. Two modes: 'real' (Web Bluetooth) and 'demo' (fake bed).
import { SERVICE, WRITE_CHAR, REPEAT_MS, PRESET_MS, STOP, frame, toHex } from './commands.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class BedLink extends EventTarget {
  constructor() {
    super();
    this.mode = 'real';
    this.device = null;
    this.char = null;
    this.streamToken = 0;
    this.safetyTimer = null;
    this.maxHoldMs = 30000;
    this.queue = Promise.resolve();
  }

  get connected() { return this.mode === 'demo' ? this._demoConnected : !!this.char; }

  log(msg, level = 'info') {
    this.dispatchEvent(new CustomEvent('log', { detail: { msg, level, t: new Date() } }));
  }
  status(text) {
    this.dispatchEvent(new CustomEvent('status', { detail: text }));
  }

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
      if (!dev && auto) { this.status('Not connected — tap Connect'); return false; }  // picker needs a tap
      if (!dev) {
        this.status('Pick your bed...');
        dev = await navigator.bluetooth.requestDevice({
          filters: [{ namePrefix: 'OKIN' }],
          optionalServices: [SERVICE],
        });
      }
      return await this._connectDevice(dev);
    } catch (e) {
      this.status('Not connected');
      this.log('Connect failed: ' + e.message, 'error');
      return false;
    }
  }

  // Reconnect without the picker if Chrome still holds permission for the bed.
  async _rememberedDevice() {
    if (!navigator.bluetooth.getDevices) { this.log('getDevices() not available; using picker'); return null; }
    const id = localStorage.getItem('bed.deviceId');
    const devices = await navigator.bluetooth.getDevices();
    const dev = devices.find(d => d.id === id) || null;
    this.log(dev ? `Remembered bed: ${dev.name}` : 'No remembered bed');
    return dev;
  }

  async _connectDevice(dev) {
    this.device = dev;
    localStorage.setItem('bed.deviceId', dev.id);
    dev.addEventListener('gattserverdisconnected', () => {
      this.char = null;
      this._stopStream();
      this.status('Disconnected');
      this.log('Bed disconnected', 'warn');
    }, { once: true });

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        this.status(`Connecting to ${dev.name} (try ${attempt})...`);
        const server = await dev.gatt.connect();
        const svc = await server.getPrimaryService(SERVICE);
        this.char = await svc.getCharacteristic(WRITE_CHAR);
        this.status(`Connected: ${dev.name}`);
        this.log(`Connected to ${dev.name}`);
        return true;
      } catch (e) {
        this.log(`Attempt ${attempt} failed: ${e.message}`, 'warn');
        await sleep(800);
      }
    }
    this.status('Could not connect. See Settings → Pair a bed.');
    return false;
  }

  async disconnect() {
    await this.release();
    if (this.mode === 'demo') { this._demoConnected = false; this.status('Not connected'); return; }
    this.device?.gatt?.disconnect();
    this.char = null;
  }

  // ---------- writing ----------
  // Writes are serialized so they never overlap; the stream loop waits for each one.
  _write(bytes) {
    this.queue = this.queue.then(async () => {
      if (this.mode === 'demo') {
        this.log('→ ' + toHex(bytes), 'tx');
        await sleep(20);
        return;
      }
      if (!this.char) throw new Error('Not connected');
      await this.char.writeValueWithResponse(bytes);
      this.log('→ ' + toHex(bytes), 'tx');
    }).catch(e => this.log('Write failed: ' + e.message, 'error'));
    return this.queue;
  }

  // Send `bytes` back-to-back every REPEAT_MS until the stream is cancelled.
  async _stream(bytes) {
    const token = ++this.streamToken;
    while (token === this.streamToken) {
      const t0 = performance.now();
      await this._write(bytes);
      const wait = REPEAT_MS - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
    }
  }

  _stopStream() {
    this.streamToken++;
    clearTimeout(this.safetyTimer);
  }

  hold(code) {
    if (!this.connected) { this.status('Connect first'); return; }
    this._stopStream();
    this._stream(frame(code));
    this.safetyTimer = setTimeout(() => { this.log('Safety timeout: stopping', 'warn'); this.release(); }, this.maxHoldMs);
  }

  async release() {
    if (!this.connected) return;
    this._stopStream();
    const stop = frame(STOP);
    await sleep(REPEAT_MS);
    await this._write(stop);
    await sleep(REPEAT_MS);
    await this._write(stop);
  }

  async preset(code) {
    if (!this.connected) { this.status('Connect first'); return; }
    this._stopStream();
    this._stream(frame(code));
    await sleep(PRESET_MS);
    await this.release();
  }

  async raw(bytes) {
    if (!this.connected) { this.status('Connect first'); return; }
    await this._write(bytes);
  }
}
