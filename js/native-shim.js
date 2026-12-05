// Inside the Android app (window.NativeBed exists), stand in for Web Bluetooth with the app's
// native Bluetooth, so the rest of the web app runs unchanged:
//   navigator.bluetooth.getDevices()   → beds this phone is paired with (no Chrome flag needed)
//   navigator.bluetooth.requestDevice() → our own bed list, with "Pair a new bed" (no nRF Connect)
//   device.gatt…writeValueWithResponse → NativeBed.write
// Also: haptics that work in silent mode, and settings sync so the widget matches the app.
(() => {
  const N = window.NativeBed;
  if (!N) return;
  document.documentElement.dataset.native = '1';

  let seq = 0;
  const pending = new Map();
  const devices = new Map();
  const scanListeners = new Set();
  const call = (fn, ...args) => new Promise((resolve, reject) => {
    const id = 'r' + (++seq);
    pending.set(id, { resolve, reject });
    N[fn](id, ...args);
  });
  window.__nativeBed = {
    emit(ev) {
      if (ev.type === 'result') {
        const p = pending.get(ev.id); if (!p) return;
        pending.delete(ev.id);
        ev.ok ? p.resolve(ev.value) : p.reject(new Error(ev.error || 'failed'));
      } else if (ev.type === 'disconnected') {
        devices.get(ev.address)?.dispatchEvent(new Event('gattserverdisconnected'));
      } else if (ev.type === 'found') {
        scanListeners.forEach(f => f(ev));
      }
    },
  };

  const hex = bytes => [...new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength)]
    .map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();

  class NativeDevice extends EventTarget {
    constructor(address, name) {
      super();
      this.id = address; this.name = name;
      const dev = this;
      const characteristic = { writeValueWithResponse: bytes => call('write', address, hex(bytes)) };
      const service = { getCharacteristic: async () => characteristic };
      const server = { connected: true, getPrimaryService: async () => service };
      this.gatt = {
        get connected() { return N.isConnected(address); },
        connect: async () => { await call('connect', address); return server; },
        disconnect: () => { N.disconnect(address); setTimeout(() => dev.dispatchEvent(new Event('gattserverdisconnected')), 0); },
      };
    }
    forget() { return Promise.resolve(); }   // the Bluetooth pairing stays; the app just drops it from its list
  }
  const deviceFor = (address, name) => {
    if (!devices.has(address)) devices.set(address, new NativeDevice(address, name));
    return devices.get(address);
  };
  const bonded = () => JSON.parse(N.bonded()).map(d => deviceFor(d.address, d.name));
  const nick = d => {
    try { const b = JSON.parse(localStorage.getItem('bed.beds') || '[]').find(x => x.id === d.id); return b?.nick || d.name; }
    catch { return d.name; }
  };

  const modal = () => import('./components/modal.js');
  const cancelled = () => new DOMException('No bed chosen', 'NotFoundError');

  async function pairNewBed() {
    const { ask } = await modal();
    if (!N.hasPermission()) { N.requestPermission(); throw new Error('Allow Bluetooth for Bed Remote, then try again.'); }
    const go = await ask({
      title: 'Pair a new bed',
      body: 'Unplug the bed for 30 seconds and plug it back in. It only accepts new phones for about a minute after power-up. Then tap Search.',
      buttons: [{ label: 'Search', value: true, kind: 'primary' }, { label: 'Cancel', value: false }],
    });
    if (!go) throw cancelled();

    const found = new Map();
    const onFound = ev => { if (!ev.bonded) found.set(ev.address, ev.name); };
    scanListeners.add(onFound);
    const searching = ask({ title: 'Searching…', body: 'Looking for beds nearby for 8 seconds.', buttons: [{ label: 'Stop', value: 'stop' }] });
    const stopped = searching.then(() => N.stopScan());
    try { await Promise.race([call('scan', 8), stopped]); } finally { scanListeners.delete(onFound); }
    document.getElementById('modal')?.close();

    if (!found.size) {
      await ask({ title: 'No new beds found', body: 'Beds you already paired don\'t show here. If yours is new, power-cycle it and try again; another phone or app connected to it also hides it.' });
      throw cancelled();
    }
    const address = await ask({
      title: 'Which bed?',
      body: 'Tap your bed to pair it. Android will ask you to confirm.',
      buttons: [...[...found].map(([a, n]) => ({ label: n, value: a })), { label: 'Cancel', value: null }],
    });
    if (!address) throw cancelled();
    ask({ title: 'Pairing…', body: 'Accept the pairing request if Android shows one.', buttons: [] });
    try { await call('bond', address); } finally { document.getElementById('modal')?.close(); }
    return deviceFor(address, found.get(address));
  }

  async function chooseBed() {
    const { ask } = await modal();
    if (!N.hasPermission()) { N.requestPermission(); throw new Error('Allow Bluetooth for Bed Remote, then try again.'); }
    const beds = bonded();
    const pick = await ask({
      title: 'Choose a bed',
      body: beds.length ? 'Beds this phone is paired with:' : 'This phone isn\'t paired with a bed yet.',
      buttons: [...beds.map(d => ({ label: nick(d), value: d.id })), { label: 'Pair a new bed…', value: '+', kind: beds.length ? '' : 'primary' }, { label: 'Cancel', value: null }],
    });
    if (pick === '+') return pairNewBed();
    if (!pick) throw cancelled();
    return devices.get(pick);
  }

  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { getDevices: async () => bonded(), requestDevice: () => chooseBed() },
  });
  navigator.vibrate = pattern => { N.haptic(Array.isArray(pattern) ? pattern[0] || 0 : pattern || 0); return true; };

  // Keep the widget's labels, icons, bed names and timings in step with the app.
  const sync = () => {
    try {
      const s = JSON.parse(localStorage.getItem('bed.settings.v1') || '{}');
      const beds = JSON.parse(localStorage.getItem('bed.beds') || '[]');
      N.syncConfig(JSON.stringify({ labels: s.labels || {}, icons: s.icons || {}, beds, presetSec: s.presetSec ?? 30, maxHoldSec: s.maxHoldSec ?? 20, vibrate: s.vibrate ?? true }));
    } catch {}
  };
  const setItem = Storage.prototype.setItem;
  let queued = false;
  Storage.prototype.setItem = function (k, v) {
    setItem.call(this, k, v);
    if (this === localStorage && (k === 'bed.settings.v1' || k === 'bed.beds') && !queued) { queued = true; setTimeout(() => { queued = false; sync(); }, 300); }
  };
  addEventListener('load', sync);
})();
