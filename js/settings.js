// Settings live in this phone's browser (localStorage). Each phone keeps its own.
import { BUTTONS } from './commands.js';

const KEY = 'bed.settings.v1';

export const DEFAULTS = {
  theme: 'dark',
  buttonStyle: 'auto',   // 'auto' = the theme's default style
  showIcons: true,
  fill: false,           // remote buttons stretch to fill the screen
  iconPos: 'top',
  align: 'auto',         // 'auto' (style decides) | 'left' | 'center' | 'right'        // 'top' | 'left' | 'right' | 'bottom' (themes with selectable button styles)
  layout: 'buttons',     // 'buttons' | 'rocker' | 'slider' for movement controls
  labels: {},            // custom button labels by id
  icons: {},             // custom icons by id ('' = no icon)
  customThemes: [],      // see js/custom-themes.js
  stopMethod: 'repeat',  // how STOP interrupts a running preset: re-sending the preset code (found 2026-12-04)
  autoConnect: true,     // connect to the remembered bed when the app opens
  autoReconnect: true,   // reconnect by itself if the connection drops
  scale: 1,
  vibrate: true,
  moveMode: 'toggle',   // 'toggle' | 'hold'
  maxHoldSec: 20,
  presetSec: 30,
  confirmPresets: false,
  demo: false,
  debug: false,
  order: BUTTONS.map(b => b.id),
  hidden: ['both-up', 'both-down', 'anti-snore'],
};

let state = load();
const listeners = new Set();

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const merged = { ...DEFAULTS, ...saved };
    // keep order valid if buttons were added or removed in a newer version
    const ids = BUTTONS.map(b => b.id);
    merged.order = [...merged.order.filter(id => ids.includes(id)), ...ids.filter(id => !merged.order.includes(id))];
    return merged;
  } catch { return { ...DEFAULTS }; }
}

export const get = () => state;

export function set(patch) {
  state = { ...state, ...patch };
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach(fn => fn(state));
}

export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export const reset = () => set({ ...DEFAULTS });

export const exportJson = () => JSON.stringify(state, null, 2);

export function importJson(text) {
  const obj = JSON.parse(text);   // throws on bad JSON; caller shows the error
  set({ ...DEFAULTS, ...obj });
  state = load();
  listeners.forEach(fn => fn(state));
}
