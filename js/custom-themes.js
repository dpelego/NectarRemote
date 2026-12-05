// Custom themes: your own colours + button style + size + icon position + optional wallpaper.
// Stored in settings.customThemes; photos are stored separately (they're large).
import * as settings from './settings.js';
import { BUTTON_STYLES } from './themes.js';

export const COLOR_FIELDS = [
  ['bg', 'Background'], ['panel', 'Panels'], ['bar', 'Title bar'], ['text', 'Text'], ['muted', 'Secondary text'],
  ['btn', 'Movement buttons'], ['btnText', 'Movement button text'], ['preset', 'Preset buttons'], ['presetText', 'Preset button text'],
  ['accent', 'Accent (running button, highlights)'], ['stop', 'STOP button'],
];
export const STARTERS = {
  dark:  { bg: '#111418', panel: '#1a1f27', bar: '#1a1f27', text: '#e8ebf0', muted: '#8b95a5', btn: '#252c38', btnText: '#e8ebf0', preset: '#1e3350', presetText: '#cfe1ff', accent: '#4f8cff', stop: '#d93a3a' },
  light: { bg: '#f3f5f8', panel: '#ffffff', bar: '#ffffff', text: '#18202b', muted: '#6b7686', btn: '#ffffff', btnText: '#18202b', preset: '#e7efff', presetText: '#1d4fb8', accent: '#2f6fe8', stop: '#dd3333' },
  dusk:  { bg: '#1b1026', panel: '#2a1838', bar: '#2a1838', text: '#f6e8ff', muted: '#b59cc8', btn: '#3a2350', btnText: '#f6e8ff', preset: '#5b2a5e', presetText: '#ffd6f0', accent: '#ff7ac6', stop: '#ff4d6d' },
  dim:   { bg: '#000000', panel: '#0a0000', bar: '#0a0000', text: '#b32020', muted: '#6e1414', btn: '#120202', btnText: '#b32020', preset: '#1a0303', presetText: '#c42a2a', accent: '#5c0b0b', stop: '#7a0e0e' },
};

const photoKey = id => 'bed.wall.' + id;
export const list = () => settings.get().customThemes || [];
export const byId = id => list().find(t => t.id === id);

export function newTheme(from = 'dark') {
  return { id: 'c' + Date.now().toString(36), name: 'My theme', colors: { ...STARTERS[from] }, style: 'flat', scale: null, iconPos: null,
    wallpaper: { type: 'none', c1: '#5b2a86', c2: '#0b6e99', angle: 160 } };
}

export function save(theme) {
  const all = list().filter(t => t.id !== theme.id);
  settings.set({ customThemes: [...all, theme] });
}
export function remove(id) {
  try { localStorage.removeItem(photoKey(id)); } catch {}
  const s = settings.get();
  settings.set({ customThemes: list().filter(t => t.id !== id), theme: s.theme === 'custom:' + id ? 'dark' : s.theme });
}
export const loadPhoto = id => { try { return localStorage.getItem(photoKey(id)); } catch { return null; } };
export function storePhoto(id, dataUrl) { localStorage.setItem(photoKey(id), dataUrl); }   // throws if storage is full

// Registry-shaped object so the rest of the app can treat it like a built-in theme.
export function asTheme(ct) {
  return { id: 'custom:' + ct.id, name: ct.name, style: null, defaultStyle: ct.style || 'flat', custom: ct,
    labels: { title: 'Bed Remote', stop: 'STOP', navRemote: 'Remote', navSettings: 'Settings', navDebug: 'Debug' } };
}

const lum = hex => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const onColor = hex => (lum(hex) > .45 ? '#111111' : '#ffffff');

// CSS variables for a custom theme, applied inline on <html> or on a preview element.
export function cssVars(ct, photo) {
  const c = ct.colors, w = ct.wallpaper || { type: 'none' };
  const v = {
    '--bg': c.bg, '--panel': c.panel, '--bar': c.bar, '--bar-text': onColor(c.bar), '--text': c.text, '--muted': c.muted,
    '--btn': c.btn, '--btn-text': c.btnText, '--btn-preset': c.preset, '--btn-preset-text': c.presetText,
    '--accent': c.accent, '--accent-text': onColor(c.accent), '--stop': c.stop, '--stop-text': onColor(c.stop),
    '--border': `color-mix(in srgb, ${c.text} 18%, ${c.panel})`, '--input': `color-mix(in srgb, ${c.panel} 75%, ${lum(c.panel) > .45 ? '#ffffff' : '#000000'})`,
    '--ok': '#4ccf7f', '--warn': '#f2b33d', '--radius': '14px',
  };
  if (w.type === 'gradient') v['--wall'] = `linear-gradient(${w.angle || 160}deg, ${w.c1}, ${w.c2})`;
  if (w.type === 'photo' && photo) v['--wall'] = `url("${photo}") center / cover no-repeat`;
  return v;
}

// Shrink a picked photo so it fits in browser storage.
export function shrinkPhoto(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

export { BUTTON_STYLES };
