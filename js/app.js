import { BUTTONS, frame, fromHex, toHex } from './commands.js';
import { BedLink } from './ble.js';
import * as settings from './settings.js';
import { THEMES, BUTTON_STYLES, themeById, effectiveStyle } from './themes.js';
import './components/bed-button.js';
import './components/debug-log.js';

const $ = sel => document.querySelector(sel);
const link = new BedLink();
const log = $('debug-log');
log.attach(link);
const byId = Object.fromEntries(BUTTONS.map(b => [b.id, b]));

// ---------- appearance ----------
const DEFAULT_LABELS = THEMES[0].labels;
function applyLook(s) {
  const root = document.documentElement;
  const theme = themeById(s.theme);
  root.dataset.theme = theme.id;
  root.dataset.btnstyle = effectiveStyle(theme, s);
  root.dataset.icons = s.showIcons ? 'on' : 'off';
  root.style.setProperty('--scale', s.scale);
  for (const el of document.querySelectorAll('body > .window [data-label], body > .stop [data-label], body > .nav [data-label]'))
    el.textContent = theme.labels[el.dataset.label] ?? DEFAULT_LABELS[el.dataset.label];
  document.title = theme.labels.title;
  requestAnimationFrame(() => {
    const bar = getComputedStyle(document.querySelector('.titlebar')).backgroundColor;
    document.querySelector('meta[name=theme-color]').setAttribute('content', bar && bar !== 'rgba(0, 0, 0, 0)' ? bar : getComputedStyle(document.body).backgroundColor);
  });
  $('#tab-debug').hidden = !s.debug;
  $('#demo-badge').hidden = !s.demo;
  link.mode = s.demo ? 'demo' : 'real';
  link.maxMoveMs = s.maxHoldSec * 1000;
  link.presetShowMs = s.presetSec * 1000;
  document.body.dataset.mode = s.moveMode;
  $('#sb-right').textContent = s.moveMode === 'hold' ? 'Hold mode' : 'Toggle mode';
}

// taskbar clock for themes that show one
function tick() { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
tick(); setInterval(tick, 20000);

// ---------- theme gallery ----------
function miniRemote(theme, s) {
  const L = theme.labels;
  return `<div class="tprev" data-theme="${theme.id}" data-btnstyle="${theme.style === 'theme' ? 'theme' : theme.defaultStyle}" data-icons="${s.showIcons ? 'on' : 'off'}">
    <div class="fx"><i></i><i></i><i></i></div>
    <div class="window">
      <header class="titlebar"><span class="t-icon">🛏️</span><span class="title">${L.title}</span><span class="winctl"><i>_</i><i>□</i><i>×</i></span></header>
      <div class="menubar"><span><u>F</u>ile</span><span><u>B</u>ed</span></div>
      <div class="connbar"><span class="status">Connected</span></div>
      <main><div class="grid">
        <div class="btn move" data-id="head-up"><span class="ico">⬆️</span><span class="lbl">Head up</span></div>
        <div class="btn move active" data-id="foot-up"><span class="ico">⤴️</span><span class="lbl">Foot up</span></div>
        <div class="btn preset" data-id="flat"><span class="ico">🛏️</span><span class="lbl">Flat</span></div>
        <div class="btn preset" data-id="zero-g"><span class="ico">🚀</span><span class="lbl">Zero-G</span></div>
      </div></main>
      <div class="statusbar"><span>Ready</span><span></span></div>
    </div>
    <div class="stop"><span>${L.stop}</span></div>
    <div class="nav"><button class="active" tabindex="-1">${L.navRemote}</button><button tabindex="-1">${L.navSettings}</button><span class="tray">9:41 PM</span></div>
  </div>`;
}

function renderThemeGrid(s) {
  const grid = $('#theme-grid');
  if (!grid.dataset.built) {
    grid.innerHTML = THEMES.map(t => `<div class="theme-tile" role="button" tabindex="0" data-theme-id="${t.id}"><div class="frame">${miniRemote(t, s)}</div>
      <div class="tname">${t.name}<small>${t.style === 'theme' ? 'own buttons' : ''}</small></div></div>`).join('');
    grid.querySelectorAll('.theme-tile').forEach(tile => tile.addEventListener('click', () => settings.set({ theme: tile.dataset.themeId })));
    grid.dataset.built = '1';
    fitPreviews();
  }
  grid.querySelectorAll('.theme-tile').forEach(tile => tile.classList.toggle('current', tile.dataset.themeId === s.theme));
}
function fitPreviews() {
  document.querySelectorAll('.theme-tile .frame').forEach(f => {
    const p = f.querySelector('.tprev');
    if (f.clientWidth) p.style.transform = `scale(${f.clientWidth / 300})`;
  });
}
window.addEventListener('resize', fitPreviews);

// ---------- remote ----------
function renderRemote(s) {
  const grid = $('#buttons');
  grid.innerHTML = '';
  for (const id of s.order) {
    if (s.hidden.includes(id)) continue;
    const b = byId[id];
    const el = document.createElement('bed-button');
    el.id = b.id;
    el.dataset.id = b.id;
    el.setAttribute('kind', b.kind);
    el.className = 'btn ' + (b.kind === 'hold' ? 'move' : 'preset');
    el.innerHTML = `<span class="ico">${b.icon}</span><span class="lbl">${b.label}</span>`;
    grid.appendChild(el);
  }
}

document.addEventListener('bed-toggle', e => {
  const b = byId[e.detail.id];
  if (link.active?.id === b.id) link.stop(); else link.start(b.id, b.code);
});
document.addEventListener('bed-start', e => { const b = byId[e.detail.id]; link.start(b.id, b.code); });
document.addEventListener('bed-end', () => link.stop());
document.addEventListener('bed-preset', e => {
  const b = byId[e.detail.id];
  if (settings.get().confirmPresets && !confirm(`Move bed to ${b.label}?`)) return;
  link.preset(b.id, b.code);
});
$('#stop').addEventListener('click', () => {
  if (settings.get().vibrate) navigator.vibrate?.([40, 40, 40]);
  link.stop();
});
// motion state → lit button + STOP visibility (CSS reads body[data-motion])
link.addEventListener('motion', e => {
  const a = e.detail;
  document.body.dataset.motion = a ? a.kind : '';
  document.querySelectorAll('bed-button').forEach(el => el.classList.toggle('active', !!a && el.dataset.id === a.id));
});
$('#connect').addEventListener('click', () => link.connected ? link.disconnect() : link.connect());
$('#pick').addEventListener('click', () => link.connect({ pick: true }));

link.addEventListener('status', e => {
  $('#status').textContent = e.detail;
  $('#sb-left').textContent = link.connected ? 'Connected' : 'Ready';
  $('#connect').textContent = link.connected ? 'Disconnect' : 'Connect';
  document.body.classList.toggle('is-connected', link.connected);
});

// ---------- tabs ----------
function showSettingsPage(page, fromHistory = false) {   // page = null → card home
  if (page && !fromHistory) history.pushState({ page }, '');   // phone back gesture returns to the cards
  $('.settings-home').hidden = !!page;
  document.querySelectorAll('.settings-page').forEach(p => p.hidden = p.dataset.page !== page);
  if (page === 'appearance') requestAnimationFrame(fitPreviews);
  window.scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x === t));
  document.querySelectorAll('main > section').forEach(sec => sec.hidden = sec.id !== t.dataset.tab);
  document.body.classList.toggle('on-remote', t.dataset.tab === 'remote');
  if (t.dataset.tab === 'settings') showSettingsPage(null);
}));
document.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => showSettingsPage(c.dataset.page)));
document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => history.back()));
window.addEventListener('popstate', e => showSettingsPage(e.state?.page || null, true));

// ---------- settings ----------
function fillSelect(sel, options, value) {
  sel.innerHTML = Object.entries(options).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  sel.value = value;
}

function renderSettings(s) {
  const theme = themeById(s.theme);
  fillSelect($('#set-btnstyle'), { auto: `Theme default (${BUTTON_STYLES.find(b => b.id === theme.defaultStyle)?.name || 'theme'})`,
    ...Object.fromEntries(BUTTON_STYLES.map(b => [b.id, b.name])) }, s.buttonStyle || 'auto');
  $('#set-btnstyle').disabled = theme.style === 'theme';
  $('#style-locked').hidden = theme.style !== 'theme';
  $('#set-icons').checked = s.showIcons;
  renderThemeGrid(s);
  $('#set-scale').value = s.scale;
  $('#scale-val').textContent = Math.round(s.scale * 100) + '%';
  $('#set-vibrate').checked = s.vibrate;
  $('#set-confirm').checked = s.confirmPresets;
  $('#set-maxhold').value = s.maxHoldSec;
  $('#set-presetsec').value = s.presetSec;
  document.querySelectorAll('input[name=movemode]').forEach(r => r.checked = r.value === s.moveMode);
  $('#set-demo').checked = s.demo;
  $('#set-debug').checked = s.debug;

  const list = $('#button-list');
  list.innerHTML = '';
  s.order.forEach((id, i) => {
    const b = byId[id];
    const row = document.createElement('li');
    row.innerHTML = `
      <label><input type="checkbox" ${s.hidden.includes(id) ? '' : 'checked'}> ${b.label}
        <small>${b.kind === 'hold' ? 'hold' : 'preset'}${b.confirmed ? ' · tested' : ''}</small></label>
      <span><button class="mini" data-dir="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button class="mini" data-dir="1" ${i === s.order.length - 1 ? 'disabled' : ''}>▼</button></span>`;
    row.querySelector('input').addEventListener('change', e => {
      const hidden = e.target.checked ? s.hidden.filter(x => x !== id) : [...s.hidden, id];
      settings.set({ hidden });
    });
    row.querySelectorAll('.mini').forEach(btn => btn.addEventListener('click', () => {
      const order = [...s.order];
      const j = i + Number(btn.dataset.dir);
      [order[i], order[j]] = [order[j], order[i]];
      settings.set({ order });
    }));
    list.appendChild(row);
  });
}

$('#set-icons').addEventListener('change', e => settings.set({ showIcons: e.target.checked }));
$('#set-btnstyle').addEventListener('change', e => settings.set({ buttonStyle: e.target.value }));
$('#set-scale').addEventListener('input', e => settings.set({ scale: Number(e.target.value) }));
$('#set-vibrate').addEventListener('change', e => settings.set({ vibrate: e.target.checked }));
$('#set-confirm').addEventListener('change', e => settings.set({ confirmPresets: e.target.checked }));
$('#set-maxhold').addEventListener('change', e => settings.set({ maxHoldSec: Math.min(60, Math.max(3, Number(e.target.value) || 20)) }));
$('#set-presetsec').addEventListener('change', e => settings.set({ presetSec: Math.min(90, Math.max(5, Number(e.target.value) || 30)) }));
document.querySelectorAll('input[name=movemode]').forEach(r => r.addEventListener('change', () => { link.stop(); settings.set({ moveMode: r.value }); }));
$('#set-demo').addEventListener('change', async e => { await link.disconnect(); settings.set({ demo: e.target.checked }); });
$('#set-debug').addEventListener('change', e => settings.set({ debug: e.target.checked }));

$('#export').addEventListener('click', async () => {
  const json = settings.exportJson();
  try { await navigator.clipboard.writeText(json); alert('Settings copied to clipboard.'); }
  catch { $('#import-text').value = json; alert('Copy the text in the box below.'); }
});
$('#import').addEventListener('click', () => {
  try { settings.importJson($('#import-text').value); alert('Settings imported.'); }
  catch (e) { alert('That is not valid settings JSON: ' + e.message); }
});
$('#reset').addEventListener('click', () => { if (confirm('Reset all settings?')) settings.reset(); });

// ---------- debug ----------
$('#raw-send').addEventListener('click', () => {
  const bytes = fromHex($('#raw-hex').value);
  if (!bytes) return alert('Enter hex bytes, e.g. 0C02000000010000000000000000');
  if (bytes.length !== 14 && !confirm(`That is ${bytes.length} bytes, not 14. Send anyway?`)) return;
  link.raw(bytes);
});
$('#code-send').addEventListener('click', () => {
  const p = parseInt($('#code-primary').value, 16);
  const sec = parseInt($('#code-secondary').value || '0', 16);
  if (Number.isNaN(p) || Number.isNaN(sec)) return alert('Enter hex codes, e.g. 00001000');
  $('#raw-hex').value = toHex(frame(p, sec));
  link.preset('debug', p);   // streams 500 ms then stops, like the official app
});
$('#log-copy').addEventListener('click', () => navigator.clipboard?.writeText(log.text()));
$('#log-clear').addEventListener('click', () => log.clear());

// ---------- boot ----------
function renderAll(s) { applyLook(s); renderRemote(s); renderSettings(s); }
settings.subscribe(renderAll);
renderAll(settings.get());

// Home-screen shortcut support: ?run=flat etc.
const run = new URLSearchParams(location.search).get('run');

(async () => {
  const ok = await link.connect({ auto: true });   // remembered bed only; the picker needs a tap
  if (run && byId[run]) {
    if (ok) link.preset(run, byId[run].code);
    else $('#status').textContent = `Connect, then tap ${byId[run].label}.`;
  }
})();
