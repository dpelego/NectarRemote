import { BUTTONS, frame, fromHex, toHex, SAVE_BIT, SAVABLE } from './commands.js';
import { BedLink } from './ble.js';
import * as settings from './settings.js';
import { THEMES, BUTTON_STYLES, themeById, effectiveStyle } from './themes.js';
import './components/bed-button.js';
import './components/bed-pair.js';
import { EMOJI, searchEmoji } from './emoji.js';
import * as custom from './custom-themes.js';
import { ask, tell, sure, choose } from './components/modal.js';
import './components/debug-log.js';

const $ = sel => document.querySelector(sel);
const link = new BedLink();
const log = $('debug-log');
log.attach(link);
const byId = Object.fromEntries(BUTTONS.map(b => [b.id, b]));

// ---------- appearance ----------
const DEFAULT_LABELS = THEMES[0].labels;
// A built-in theme, or a custom one ('custom:<id>'); falls back to Dark if a custom theme was deleted.
function resolveTheme(s) {
  if (s.theme?.startsWith('custom:')) { const ct = custom.byId(s.theme.slice(7)); if (ct) return custom.asTheme(ct); }
  return themeById(s.theme);
}
let appliedVars = [];
function applyLook(s) {
  const root = document.documentElement;
  const theme = resolveTheme(s);
  root.dataset.theme = theme.custom ? 'custom' : theme.id;
  appliedVars.forEach(k => root.style.removeProperty(k)); appliedVars = [];
  if (theme.custom) {
    const vars = custom.cssVars(theme.custom, theme.custom.wallpaper?.type === 'photo' ? custom.loadPhoto(theme.custom.id) : null);
    for (const [k, v] of Object.entries(vars)) { root.style.setProperty(k, v); appliedVars.push(k); }
    s = { ...s, scale: theme.custom.scale ?? s.scale, iconPos: theme.custom.iconPos ?? s.iconPos };
  }
  root.dataset.btnstyle = effectiveStyle(theme, s);
  root.dataset.icons = s.showIcons ? 'on' : 'off';
  root.dataset.iconpos = s.iconPos;
  root.dataset.align = s.align;
  root.dataset.fill = s.fill ? 'on' : 'off';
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
  link.autoReconnect = s.autoReconnect;
  link.presetStop = s.stopMethod;
  document.body.dataset.mode = s.moveMode;
  $('#sb-right').textContent = s.moveMode === 'hold' ? 'Hold mode' : 'Toggle mode';
}

// taskbar clock for themes that show one
function tick() { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
tick(); setInterval(tick, 20000);

// ---------- theme gallery ----------
function varStyle(ct) {
  const v = custom.cssVars(ct, ct.wallpaper?.type === 'photo' ? (ct._photo ?? custom.loadPhoto(ct.id)) : null);
  return Object.entries(v).map(([k, x]) => `${k}:${x.replaceAll('"', "'")}`).join(';');
}
function miniRemote(theme, s, id = '') {
  const L = theme.labels;
  const dt = theme.custom ? 'custom' : theme.id;
  const style = theme.custom ? ` style="${varStyle(theme.custom)}"` : '';
  return `<div class="tprev"${id ? ` id="${id}"` : ''} data-theme="${dt}"${style} data-btnstyle="${theme.style === 'theme' ? 'theme' : theme.defaultStyle}" data-icons="${s.showIcons ? 'on' : 'off'}">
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
    if (p && f.clientWidth) p.style.transform = `scale(${f.clientWidth / p.offsetWidth})`;
  });
}
window.addEventListener('resize', fitPreviews);

// ---------- remote ----------
const labelOf = (s, b) => s.labels[b.id] || b.label;
const codeOf = b => b.code;
const iconOf = (s, b) => (b.id in s.icons ? s.icons[b.id] : b.icon);
const PAIR_LABEL = { head: 'Head', foot: 'Foot', both: 'Both' };

function renderRemote(s) {
  const grid = $('#buttons');
  grid.innerHTML = '';
  grid.dataset.layout = s.layout;
  const pairsDone = new Set();
  for (const id of s.order) {
    const b = byId[id];
    if (s.layout !== 'buttons' && b.kind === 'hold') {
      const motor = id.split('-')[0];
      const upId = `${motor}-up`, downId = `${motor}-down`;
      if (pairsDone.has(motor) || (s.hidden.includes(upId) && s.hidden.includes(downId))) continue;
      pairsDone.add(motor);
      const el = document.createElement('bed-pair');
      Object.assign(el.dataset, { up: upId, down: downId, layout: s.layout, label: PAIR_LABEL[motor], icon: s.showIcons ? iconOf(s, byId[upId]) : '' });
      grid.appendChild(el);
      continue;
    }
    if (s.hidden.includes(id)) continue;
    const el = document.createElement('bed-button');
    el.id = b.id;
    el.dataset.id = b.id;
    el.setAttribute('kind', b.kind);
    el.className = 'btn ' + (b.kind === 'hold' ? 'move' : 'preset');
    const ico = iconOf(s, b);
    el.innerHTML = `${ico ? `<span class="ico">${ico}</span>` : ''}<span class="lbl">${labelOf(s, b)}</span>`;
    grid.appendChild(el);
  }
  syncMotion(link.active);
}

function syncMotion(a) {
  document.body.dataset.motion = a ? a.kind : '';
  document.querySelectorAll('bed-button').forEach(el => el.classList.toggle('active', !!a && el.dataset.id === a.id));
  document.querySelectorAll('bed-pair').forEach(el => {
    el.dataset.state = a && a.id === el.dataset.up ? 'up' : a && a.id === el.dataset.down ? 'down' : '';
  });
}

document.addEventListener('bed-toggle', e => {
  const b = byId[e.detail.id];
  if (link.active?.id === b.id) link.stop(); else link.start(b.id, codeOf(b));
});
document.addEventListener('bed-start', e => { const b = byId[e.detail.id]; link.start(b.id, codeOf(b)); });
document.addEventListener('bed-end', () => link.stop());
document.addEventListener('bed-preset', async e => {
  const b = byId[e.detail.id];
  if (link.active?.id === b.id) { link.stop(); return; }   // tapping a running preset again stops it
  if (settings.get().confirmPresets && !(await sure(`Move to ${labelOf(settings.get(), b)}?`, 'The bed will move on its own until it reaches this position.', 'Move'))) return;
  link.preset(b.id, codeOf(b));
});
$('#stop').addEventListener('click', () => {
  if (settings.get().vibrate) navigator.vibrate?.([40, 40, 40]);
  link.stop();
});
// ---------- connection dialogs ----------
let connDialogOpen = false;
link.addEventListener('need-connection', async e => {
  if (connDialogOpen) return;
  connDialogOpen = true;
  const { retry, id } = e.detail;
  const b = byId[id], name = b ? labelOf(settings.get(), b) : null;
  const runAfter = retry && b && (b.kind === 'preset' || settings.get().moveMode === 'toggle');
  const go = await ask({
    title: 'Not connected to the bed',
    body: runAfter ? `Connect now and ${name} will run straight after.` : 'Connect to the bed, then try again.',
    buttons: [{ label: runAfter ? `Connect and run ${name}` : 'Connect', value: true, kind: 'primary' }, { label: 'Cancel', value: false }],
  });
  connDialogOpen = false;
  if (go && await link.connect() && runAfter) retry();
});
link.addEventListener('lost', async () => {
  if (connDialogOpen) return;
  connDialogOpen = true;
  const go = await ask({ title: 'Lost the connection', body: 'The bed stopped responding and reconnecting didn\'t work. It may be out of range or powered off.',
    buttons: [{ label: 'Reconnect', value: true, kind: 'primary' }, { label: 'Not now', value: false }] });
  connDialogOpen = false;
  if (go) link.connect();
});

// motion state → lit button / rocker tilt / slider position + STOP visibility
link.addEventListener('motion', e => syncMotion(e.detail));
$('#connect').addEventListener('click', () => link.connected ? link.disconnect() : link.connect());
$('#pick').addEventListener('click', () => link.connect({ pick: true }));

// ---------- beds: list, rename, use, forget, quick switch ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderBeds() {
  if ($('#bed-list').contains(document.activeElement)) return;   // don't yank the field while a name is being typed
  const beds = link.beds, active = link.activeId;
  $('#bed-list').innerHTML = beds.map(b => {
    const on = b.id === active && link.connected;
    return `<div class="bed-row" data-id="${esc(b.id)}">
      <input class="bed-nick" value="${esc(b.nick)}" placeholder="${esc(b.name)}" aria-label="Name for ${esc(b.name)}" maxlength="30">
      <small>${esc(b.name)}${on ? ' · <span class="bed-on">connected</span>' : b.id === active ? ' · current bed' : ''}</small>
      <span class="bed-actions">${on ? '' : '<button class="mini bed-use">Use</button>'}<button class="mini bed-forget">Forget</button></span>
    </div>`;
  }).join('');
  $('#bed-list').querySelectorAll('.bed-row').forEach(row => {
    const id = row.dataset.id, inp = row.querySelector('.bed-nick');
    inp.addEventListener('change', () => {
      link.rename(id, inp.value);
      if (id === link.activeId && link.connected) link.status(`Connected: ${link.nameOf(id)}`);
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    row.querySelector('.bed-use')?.addEventListener('click', () => link.use(id));
    row.querySelector('.bed-forget').addEventListener('click', async () => {
      if (await sure(`Forget ${link.nameOf(id)}?`, 'This removes it from the app on this phone. The Bluetooth pairing stays, so you can add it again any time.', 'Forget', 'danger')) link.forget(id);
    });
  });
  $('#bed-switch').hidden = beds.length < 2 || settings.get().demo;
}
link.addEventListener('beds', renderBeds);
$('#bed-switch').addEventListener('click', async () => {
  const active = link.activeId;
  const id = await ask({ title: 'Which bed?', body: 'Switching disconnects the current bed first.',
    buttons: [...link.beds.map(b => ({ label: (b.id === active && link.connected ? '✓ ' : '') + link.nameOf(b.id), value: b.id, kind: b.id === active ? 'primary' : '' })), { label: 'Cancel', value: null }] });
  if (id) link.use(id);
});
renderBeds();

// ---------- install prompt (Chrome fires this only when the app isn't installed yet) ----------
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#install').hidden = false; });
addEventListener('appinstalled', () => { installEvt = null; $('#install').hidden = true; });
$('#install').addEventListener('click', async () => {
  if (!installEvt) return;
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice;
  if (outcome === 'accepted') { installEvt = null; $('#install').hidden = true; }
});

link.addEventListener('status', e => {
  $('#status').textContent = e.detail;
  $('#sb-left').textContent = link.connected ? 'Connected' : 'Ready';
  $('#connect').textContent = link.connected ? 'Disconnect' : 'Connect';
  document.body.classList.toggle('is-connected', link.connected);
  renderBeds();
});

// ---------- tabs ----------
let navDepth = 0;            // how many settings sub-pages are stacked in history
let unwinding = null, finishUnwind = null;   // pending history.go() when leaving via the tab bar
function showSettingsPage(page, fromHistory = false) {   // page = null → card home
  if (page && !fromHistory) {
    if (unwinding) return unwinding.then(() => showSettingsPage(page));   // wait until history has settled
    history.pushState({ page, depth: ++navDepth }, '');                    // phone back gesture steps back one page
  }
  $('.settings-home').hidden = !!page;
  document.querySelectorAll('.settings-page').forEach(p => p.hidden = p.dataset.page !== page);
  if (page === 'appearance') requestAnimationFrame(fitPreviews);
  window.scrollTo(0, 0);
}
function unwindSettings() {   // leaving via the tab bar: drop the sub-pages from history in one go
  if (navDepth > 0 && !unwinding) {
    const d = navDepth; navDepth = 0;
    unwinding = new Promise(r => { finishUnwind = r; });
    history.go(-d);
  }
  showSettingsPage(null, true);
}
document.querySelectorAll('nav button').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x === t));
  document.querySelectorAll('main > section').forEach(sec => sec.hidden = sec.id !== t.dataset.tab);
  document.body.classList.toggle('on-remote', t.dataset.tab === 'remote');
  unwindSettings();
}));
document.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => showSettingsPage(c.dataset.page)));
document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => history.back()));
window.addEventListener('popstate', e => {
  if (unwinding) { const done = finishUnwind; unwinding = finishUnwind = null; navDepth = 0; showSettingsPage(null, true); done(); return; }
  navDepth = e.state?.depth || 0;
  showSettingsPage(e.state?.page || null, true);
});

// ---------- visual pickers: a <select> becomes a button that opens a grid of previews ----------
const demo = (style, { iconpos, align } = {}, two = true) =>
  `<div class="style-demo" data-btnstyle="${style}"${iconpos ? ` data-iconpos="${iconpos}"` : ''}${align && align !== 'auto' ? ` data-align="${align}"` : ''}>` +
  `<div class="grid${two ? '' : ' one'}">${two ? '<div class="btn move"><span class="ico">⬆️</span><span class="lbl">Head</span></div>' : ''}` +
  `<div class="btn preset"><span class="ico">🛏️</span><span class="lbl">${two ? 'Flat' : 'Zero-G'}</span></div></div></div>`;
const pickers = [];
function visualSelect(sel, build) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'pick-btn';
  sel.hidden = true; sel.after(btn);
  const refresh = () => { btn.textContent = sel.selectedOptions[0]?.textContent || ''; btn.disabled = sel.disabled; };
  btn.addEventListener('click', async e => {
    e.preventDefault();
    const { title, tiles, vars } = build();
    const v = await choose({ title, tiles, current: sel.value, vars });
    if (v != null && v !== sel.value) { sel.value = v; sel.dispatchEvent(new Event('change')); }
    refresh();
  });
  pickers.push(refresh);
}
function refreshPickers() { pickers.forEach(f => f()); }
const optionTiles = (sel, html) => [...sel.options].map(o => ({ value: o.value, label: o.textContent, html: html(o.value) }));
const appStyle = () => { const s = settings.get(); return effectiveStyle(resolveTheme(s), s); };
const appPos = () => { const s = settings.get(); return resolveTheme(s).custom?.iconPos || s.iconPos; };

visualSelect($('#set-iconpos'), () => ({ title: 'Icon position', tiles: optionTiles($('#set-iconpos'), v => demo(appStyle(), { iconpos: v, align: settings.get().align }, false)) }));
visualSelect($('#set-align'), () => ({ title: 'Alignment', tiles: optionTiles($('#set-align'), v => demo(appStyle(), { iconpos: appPos(), align: v }, false)) }));
visualSelect($('#tb-style'), () => ({ title: 'Button style', vars: custom.cssVars(draft),
  tiles: BUTTON_STYLES.map(b => ({ value: b.id, label: b.name, html: demo(b.id, { iconpos: draft.iconPos || settings.get().iconPos }) })) }));
visualSelect($('#tb-iconpos'), () => ({ title: 'Icon position', vars: custom.cssVars(draft),
  tiles: optionTiles($('#tb-iconpos'), v => demo(draft.style, { iconpos: v || settings.get().iconPos }, false)) }));

// ---------- collapsible sections ----------
// Settings sub-pages: every <h3> and what follows it (up to the next <h3>) folds into a <details>.
// Debug tab: tap a box's caption to fold it. Open/closed state is remembered per section.
const foldKey = 'bed.folds.v1';
const folds = (() => { try { return JSON.parse(localStorage.getItem(foldKey)) || {}; } catch { return {}; } })();
const saveFolds = () => localStorage.setItem(foldKey, JSON.stringify(folds));
document.querySelectorAll('.settings-page').forEach(page => {
  for (const h of [...page.querySelectorAll(':scope > h3')]) {
    const key = page.dataset.page + ':' + h.textContent.trim();
    const d = document.createElement('details'); d.className = 'fold'; d.open = folds[key] === true;   // closed until opened once
    const sum = document.createElement('summary');
    h.before(d); sum.appendChild(h); d.appendChild(sum);
    const tag = document.createElement('small'); tag.className = 'fold-tag'; tag.textContent = h.dataset.tag || '';
    if (h.id) tag.id = h.id + '-text';
    sum.appendChild(tag);
    while (d.nextSibling && !(d.nextSibling.nodeType === 1 && d.nextSibling.matches('h3, details.fold'))) d.appendChild(d.nextSibling);
    d.addEventListener('toggle', () => { folds[key] = d.open; saveFolds(); if (d.open && page.dataset.page === 'appearance') requestAnimationFrame(fitPreviews); });
  }
});
document.querySelectorAll('#debug > fieldset').forEach(fs => {
  const lg = fs.querySelector(':scope > legend'); if (!lg) return;
  const key = 'debug:' + lg.firstChild.textContent.trim();
  fs.classList.add('foldable'); fs.classList.toggle('folded', folds[key] === false);
  lg.addEventListener('click', e => {
    if (e.target.closest('button')) return;   // Copy / Clear in the Log caption
    fs.classList.toggle('folded'); folds[key] = !fs.classList.contains('folded'); saveFolds();
  });
});

// ---------- settings ----------
function fillSelect(sel, options, value) {
  sel.innerHTML = Object.entries(options).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  sel.value = value;
}

function renderSettings(s) {
  const theme = resolveTheme(s);
  renderCustomGrid(s);
  $('#style-locked').hidden = theme.style !== 'theme';
  $('#set-icons').checked = s.showIcons;
  $('#set-fill').checked = s.fill;
  renderThemeGrid(s);
  $('#set-scale').value = s.scale;
  $('#scale-val').textContent = Math.round(s.scale * 100) + '%';
  $('#set-vibrate').checked = s.vibrate;
  $('#set-confirm').checked = s.confirmPresets;
  $('#set-maxhold').value = s.maxHoldSec;
  $('#set-presetsec').value = s.presetSec;
  document.querySelectorAll('input[name=movemode]').forEach(r => r.checked = r.value === s.moveMode);
  $('#set-demo').checked = s.demo;
  $('#set-autoconnect').checked = s.autoConnect;
  $('#set-autoreconnect').checked = s.autoReconnect;
  $('#set-debug').checked = s.debug;

  const list = $('#button-list');
  list.innerHTML = '';
  s.order.forEach((id, i) => {
    const b = byId[id];
    const row = document.createElement('li');
    row.innerHTML = `
      <label><input type="checkbox" ${s.hidden.includes(id) ? '' : 'checked'}></label>
      <button class="row-edit" aria-label="Edit ${labelOf(s, b)}"><span class="row-ico">${iconOf(s, b) || '·'}</span><span class="row-name">${labelOf(s, b)}
        <small>${b.id.startsWith('mem') ? 'memory' : b.kind === 'hold' ? 'movement' : 'preset'}${b.confirmed ? ' · tested' : ''}</small></span><span class="row-go">Edit ›</span></button>
      <span><button class="mini" data-dir="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button class="mini" data-dir="1" ${i === s.order.length - 1 ? 'disabled' : ''}>▼</button></span>`;
    row.querySelector('input').addEventListener('change', e => {
      const hidden = e.target.checked ? s.hidden.filter(x => x !== id) : [...s.hidden, id];
      settings.set({ hidden });
    });
    row.querySelector('.row-edit').addEventListener('click', () => openEditor(id));
    row.querySelectorAll('.mini').forEach(btn => btn.addEventListener('click', () => {
      const order = [...s.order];
      const j = i + Number(btn.dataset.dir);
      [order[i], order[j]] = [order[j], order[i]];
      settings.set({ order });
    }));
    list.appendChild(row);
  });
  if (editingId) renderEditor(s);

  const locked = theme.style === 'theme';
  $('#style-grid').hidden = locked;
  $('#iconpos-row').hidden = locked;
  $('#align-row').hidden = locked;
  $('#set-align').value = s.align;
  const themePos = theme.custom?.iconPos;
  $('#set-iconpos').value = themePos || s.iconPos;
  $('#set-iconpos').disabled = !!themePos;
  $('#iconpos-note').hidden = !themePos;
  document.querySelectorAll('input[name=layout]').forEach(r => r.checked = r.value === s.layout);
  renderStyleGrid(s, theme);
  refreshPickers();
}

// ---------- button style gallery ----------
function renderStyleGrid(s, theme) {
  const grid = $('#style-grid');
  const current = effectiveStyle(theme, s);
  if (grid.dataset.theme !== theme.id) {
    grid.innerHTML = BUTTON_STYLES.map(st => `<div class="style-tile" role="button" tabindex="0" data-style="${st.id}">
      <div class="style-demo" data-btnstyle="${st.id}"><div class="grid"><div class="btn move"><span class="ico">⬆️</span><span class="lbl">Head</span></div>
      <div class="btn preset"><span class="ico">🛏️</span><span class="lbl">Flat</span></div></div></div><span class="sname">${st.name}${st.id === theme.defaultStyle ? ' · default' : ''}</span></div>`).join('');
    grid.querySelectorAll('.style-tile').forEach(t => t.addEventListener('click', () => pickStyle(t.dataset.style)));
    grid.dataset.theme = theme.id;
  }
  grid.querySelectorAll('.style-tile').forEach(t => t.classList.toggle('current', t.dataset.style === current));
  const styleName = BUTTON_STYLES.find(b => b.id === current)?.name;
  $('#tag-style-text').textContent = theme.style === 'theme' ? 'Set by the theme' : `Current: ${styleName || current}`;
  $('#tag-theme-text').textContent = `Current: ${theme.name}`;
}

async function pickStyle(styleId) {
  const s = settings.get(), theme = resolveTheme(s);
  if (!theme.custom) return settings.set({ buttonStyle: styleId === theme.defaultStyle ? 'auto' : styleId });
  const ct = theme.custom;
  if (styleId === ct.style) return;
  const name = id => BUTTON_STYLES.find(b => b.id === id)?.name || id;
  const choice = await ask({
    title: `Change ${ct.name}'s buttons?`,
    body: `${ct.name} was designed with ${name(ct.style)} buttons. Switching to ${name(styleId)} changes the look you built, everywhere this theme is used.`,
    buttons: [
      { label: `Update ${ct.name}`, value: 'update', kind: 'primary' },
      { label: 'Save as a new theme', value: 'copy' },
      { label: 'Keep it as it is', value: null },
    ],
  });
  if (choice === 'update') custom.save({ ...ct, style: styleId });
  if (choice === 'copy') {
    const copy = { ...structuredClone(ct), id: custom.newTheme().id, name: `${ct.name} (${name(styleId)})`, style: styleId };
    const photo = ct.wallpaper?.type === 'photo' ? custom.loadPhoto(ct.id) : null;
    try { if (photo) custom.storePhoto(copy.id, photo); } catch { copy.wallpaper = { ...copy.wallpaper, type: 'none' }; }
    custom.save(copy);
    settings.set({ theme: 'custom:' + copy.id });
  }
}

// ---------- button editor + icon picker ----------
let editingId = null, pickerCat = Object.keys(EMOJI)[0];
function openEditor(id) { editingId = id; renderEditor(settings.get()); showSettingsPage('edit-button'); }
function renderEditor(s) {
  const b = byId[editingId];
  $('#ed-title').textContent = labelOf(s, b);
  $('#ed-label').value = labelOf(s, b);
  $('#ed-label').placeholder = b.label;
  $('#ed-icon').textContent = iconOf(s, b) || 'None';
  $('#ed-show').checked = !s.hidden.includes(b.id);
  const canSave = SAVABLE.includes(b.id) && codeOf(b) != null;
  $('#ed-save-box').hidden = !canSave;
  $('#ed-kind').textContent = b.kind === 'hold' ? 'Movement button: runs until stopped (Toggle) or while held (Hold).' : 'Preset: one tap, the bed finishes the move on its own.';
}
$('#ed-label').addEventListener('change', e => {
  const s = settings.get(), v = e.target.value.trim(), labels = { ...s.labels };
  if (!v || v === byId[editingId].label) delete labels[editingId]; else labels[editingId] = v;
  settings.set({ labels });
});
$('#ed-show').addEventListener('change', e => {
  const s = settings.get();
  settings.set({ hidden: e.target.checked ? s.hidden.filter(x => x !== editingId) : [...s.hidden, editingId] });
});
$('#ed-reset').addEventListener('click', () => {
  const s = settings.get(), labels = { ...s.labels }, icons = { ...s.icons };
  delete labels[editingId]; delete icons[editingId];
  settings.set({ labels, icons });
});
$('#ed-pick').addEventListener('click', () => { renderPicker(); showSettingsPage('icon-picker'); });
$('#ed-save').addEventListener('click', async () => {
  const s = settings.get(), b = byId[editingId], name = labelOf(s, b);
  const ok = await sure(`Save to ${name}?`, `The bed's current position replaces what's stored in ${name}, the same as holding that button on the remote. Move the bed where you want it first.`, `Save to ${name}`);
  if (!ok) return;
  if (await link.burst(SAVE_BIT | codeOf(b))) tell('Saved', `Tap ${name} on the remote to check it returns here. Saving from the app is untested on your bed, so try it once before relying on it.`);
});

function renderPicker() {
  const q = $('#pk-search').value;
  $('#pk-tabs').innerHTML = Object.keys(EMOJI).map(c => `<button class="chip ${c === pickerCat && !q ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('');
  $('#pk-tabs').querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { pickerCat = c.dataset.cat; $('#pk-search').value = ''; renderPicker(); }));
  const items = q ? searchEmoji(q) : EMOJI[pickerCat];
  const current = iconOf(settings.get(), byId[editingId]);
  $('#pk-grid').innerHTML = items.length ? items.map(it => `<button class="emo ${it.e === current ? 'on' : ''}" title="${it.k}">${it.e}</button>`).join('')
    : '<p class="hint">No icons match.</p>';
  $('#pk-grid').querySelectorAll('.emo').forEach(btn => btn.addEventListener('click', () => setIcon(btn.textContent)));
}
function setIcon(icon) {
  const s = settings.get();
  settings.set({ icons: { ...s.icons, [editingId]: icon } });
  history.back();   // back to the editor
}
$('#pk-search').addEventListener('input', renderPicker);
$('#pk-none').addEventListener('click', () => setIcon(''));


$('#set-icons').addEventListener('change', e => settings.set({ showIcons: e.target.checked }));
$('#set-fill').addEventListener('change', e => settings.set({ fill: e.target.checked }));
$('#set-iconpos').addEventListener('change', e => settings.set({ iconPos: e.target.value }));
$('#set-align').addEventListener('change', e => settings.set({ align: e.target.value }));
document.querySelectorAll('input[name=layout]').forEach(r => r.addEventListener('change', () => { link.stop(); settings.set({ layout: r.value }); }));
$('#set-scale').addEventListener('input', e => settings.set({ scale: Number(e.target.value) }));
$('#set-vibrate').addEventListener('change', e => settings.set({ vibrate: e.target.checked }));
$('#set-confirm').addEventListener('change', e => settings.set({ confirmPresets: e.target.checked }));
$('#set-maxhold').addEventListener('change', e => settings.set({ maxHoldSec: Math.min(60, Math.max(3, Number(e.target.value) || 20)) }));
$('#set-presetsec').addEventListener('change', e => settings.set({ presetSec: Math.min(90, Math.max(5, Number(e.target.value) || 30)) }));
document.querySelectorAll('input[name=movemode]').forEach(r => r.addEventListener('change', () => { link.stop(); settings.set({ moveMode: r.value }); }));
$('#set-demo').addEventListener('change', async e => { await link.disconnect(); settings.set({ demo: e.target.checked }); });
$('#set-debug').addEventListener('change', e => settings.set({ debug: e.target.checked }));
$('#set-autoconnect').addEventListener('change', e => settings.set({ autoConnect: e.target.checked }));
$('#set-autoreconnect').addEventListener('change', e => settings.set({ autoReconnect: e.target.checked }));

$('#export').addEventListener('click', async () => {
  const json = settings.exportJson();
  try { await navigator.clipboard.writeText(json); tell('Settings copied', 'Paste them into Import on another phone to copy your setup.'); }
  catch { $('#import-text').value = json; tell('Copy manually', 'Your settings are in the box below; select and copy them.'); }
});
$('#import').addEventListener('click', () => {
  try { settings.importJson($('#import-text').value); tell('Settings imported', 'Everything from the pasted settings is now active.'); }
  catch (e) { tell('Could not import', 'That text is not valid settings JSON: ' + e.message); }
});
$('#reset').addEventListener('click', async () => { if (await sure('Reset all settings?', 'Themes, buttons, labels and behavior go back to the defaults. Custom themes are deleted too.', 'Reset', 'danger')) settings.reset(); });

// ---------- debug ----------
$('#raw-send').addEventListener('click', async () => {
  const bytes = fromHex($('#raw-hex').value);
  if (!bytes) return tell('Not hex', 'Enter hex bytes, e.g. 0C02000000010000000000000000');
  if (bytes.length !== 14 && !(await sure('Unusual length', `That is ${bytes.length} bytes; the bed expects 14. Send anyway?`, 'Send'))) return;
  link.raw(bytes);
});
$('#code-send').addEventListener('click', () => {
  const p = parseInt($('#code-primary').value, 16);
  const sec = parseInt($('#code-secondary').value || '0', 16);
  if (Number.isNaN(p) || Number.isNaN(sec)) return tell('Not hex', 'Enter 8-digit hex codes, e.g. 00001000');
  $('#raw-hex').value = toHex(frame(p, sec));
  link.preset('debug', p);   // streams 500 ms then stops, like the official app
});
$('#log-copy').addEventListener('click', () => navigator.clipboard?.writeText(log.text()));
$('#log-clear').addEventListener('click', () => log.clear());

// ---------- custom themes: gallery + builder ----------
function renderCustomGrid(s) {
  const grid = $('#custom-grid');
  grid.innerHTML = custom.list().map(ct => {
    const t = custom.asTheme(ct);
    return `<div class="theme-tile ${s.theme === t.id ? 'current' : ''}" role="button" tabindex="0" data-theme-id="${t.id}"><div class="frame">${miniRemote(t, s)}</div>
      <div class="tname">${ct.name}<button class="mini edit-ct" data-ct="${ct.id}">Edit</button></div></div>`;
  }).join('') + `<div class="theme-tile new-ct" role="button" tabindex="0"><div class="frame new-frame">＋<small>New custom theme</small></div><div class="tname">Create</div></div>`;
  grid.querySelectorAll('.theme-tile[data-theme-id]').forEach(tile => tile.addEventListener('click', e => {
    if (e.target.closest('.edit-ct')) return;
    settings.set({ theme: tile.dataset.themeId });
  }));
  grid.querySelectorAll('.edit-ct').forEach(b => b.addEventListener('click', () => openBuilder(structuredClone(custom.byId(b.dataset.ct)))));
  grid.querySelector('.new-ct').addEventListener('click', () => openBuilder(custom.newTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'), true));
  requestAnimationFrame(fitPreviews);
}

let draft = null, draftIsNew = false;
function openBuilder(ct, isNew = false) {
  draft = ct; draftIsNew = isNew;
  draft._photo = draft.wallpaper?.type === 'photo' ? custom.loadPhoto(draft.id) : null;
  $('#tb-delete').hidden = isNew;
  buildBuilderForm();
  showSettingsPage('theme-builder');
  renderBuilderPreview();
}
function buildBuilderForm() {
  $('#tb-name').value = draft.name;
  $('#tb-colors').innerHTML = custom.COLOR_FIELDS.map(([k, label]) =>
    `<label>${label}<input type="color" data-color="${k}" value="${draft.colors[k]}"></label>`).join('');
  $('#tb-colors').querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { draft.colors[inp.dataset.color] = inp.value; renderBuilderPreview(); }));
  $('#tb-style').innerHTML = BUTTON_STYLES.map(b => `<option value="${b.id}">${b.name}</option>`).join('');
  $('#tb-style').value = draft.style;
  $('#tb-iconpos').value = draft.iconPos ?? '';
  $('#tb-ownsize').checked = draft.scale != null;
  $('#tb-scale').value = draft.scale ?? settings.get().scale;
  $('#tb-scale').disabled = draft.scale == null;
  const w = draft.wallpaper;
  document.querySelectorAll('input[name=tb-wall]').forEach(r => r.checked = r.value === w.type);
  $('#tb-c1').value = w.c1; $('#tb-c2').value = w.c2; $('#tb-angle').value = w.angle;
  $('#tb-grad').hidden = w.type !== 'gradient';
  $('#tb-photo').hidden = w.type !== 'photo';
  $('#tb-photo-msg').textContent = draft._photo ? 'Photo selected.' : 'No photo yet.';
  refreshPickers();
}
function renderBuilderPreview() {
  const t = custom.asTheme(draft);
  t.style = null; t.defaultStyle = draft.style;
  $('#tb-preview').innerHTML = miniRemote(t, settings.get(), 'tb-prev');
  const prev = $('#tb-prev');
  if (draft.iconPos) prev.dataset.iconpos = draft.iconPos;
  requestAnimationFrame(() => { const f = $('#tb-preview'); if (!f.clientWidth) return; const k = f.clientWidth / prev.offsetWidth; prev.style.transform = `scale(${k})`; f.style.height = (prev.offsetHeight * k) + 'px'; });
}
$('#tb-name').addEventListener('input', e => { draft.name = e.target.value || 'My theme'; });
$('#tb-style').addEventListener('change', e => { draft.style = e.target.value; renderBuilderPreview(); });
$('#tb-iconpos').addEventListener('change', e => { draft.iconPos = e.target.value || null; renderBuilderPreview(); });
$('#tb-ownsize').addEventListener('change', e => { draft.scale = e.target.checked ? Number($('#tb-scale').value) : null; $('#tb-scale').disabled = !e.target.checked; });
$('#tb-scale').addEventListener('input', e => { draft.scale = Number(e.target.value); });
document.querySelectorAll('#tb-starters .chip').forEach(c => c.addEventListener('click', () => {
  draft.colors = { ...custom.STARTERS[c.dataset.starter] }; buildBuilderForm(); renderBuilderPreview();
}));
document.querySelectorAll('input[name=tb-wall]').forEach(r => r.addEventListener('change', () => {
  draft.wallpaper.type = r.value; buildBuilderForm(); renderBuilderPreview();
}));
['tb-c1', 'tb-c2', 'tb-angle'].forEach(id => $('#' + id).addEventListener('input', () => {
  draft.wallpaper.c1 = $('#tb-c1').value; draft.wallpaper.c2 = $('#tb-c2').value; draft.wallpaper.angle = Number($('#tb-angle').value); renderBuilderPreview();
}));
$('#tb-file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { draft._photo = await custom.shrinkPhoto(f); $('#tb-photo-msg').textContent = 'Photo selected.'; renderBuilderPreview(); }
  catch (err) { $('#tb-photo-msg').textContent = err.message; }
});
$('#tb-save').addEventListener('click', () => {
  const ct = structuredClone({ ...draft, _photo: undefined });
  if (ct.wallpaper.type === 'photo') {
    if (!draft._photo) return tell('No photo yet', 'Pick a photo first, or choose another wallpaper.');
    try { custom.storePhoto(ct.id, draft._photo); }
    catch { return tell('Photo too big', 'There is not enough room to store that photo on this phone. Try a smaller one.'); }
  }
  custom.save(ct);
  settings.set({ theme: 'custom:' + ct.id });
  history.back();
});
$('#tb-delete').addEventListener('click', async () => {
  if (!(await sure(`Delete "${draft.name}"?`, 'This custom theme and its wallpaper are removed from this phone.', 'Delete', 'danger'))) return;
  custom.remove(draft.id);
  history.back();
});

// ---------- boot ----------
if (history.state?.page) history.replaceState(null, '');   // reopened while on a sub-page: start clean
const canRemember = !!navigator.bluetooth?.getDevices;
$('#remember-note').hidden = !navigator.bluetooth || canRemember;
$('#remember-status').textContent = !navigator.bluetooth ? 'No Bluetooth in this browser.' : canRemember
  ? 'This Chrome remembers your bed, so the app can reconnect on its own when it opens.'
  : 'This Chrome forgets your bed when the app closes, so you pick it once per launch. See below to fix that.';

function renderAll(s) { applyLook(s); renderRemote(s); renderSettings(s); }
settings.subscribe(renderAll);
renderAll(settings.get());

// Home-screen shortcuts open ./?run=<button id>. If the bed reconnects silently the preset runs at once;
// otherwise Chrome needs a tap before it may open the Bluetooth picker, so ask for one.
const run = new URLSearchParams(location.search).get('run');
if (run) history.replaceState(null, '', location.pathname);   // a reload shouldn't re-run it

(async () => {
  const ok = settings.get().autoConnect || settings.get().demo ? await link.connect({ auto: true }) : false;   // remembered bed only; the picker needs a tap
  const b = run && byId[run];
  if (!b || codeOf(b) == null) return;
  if (ok) return link.preset(b.id, codeOf(b));
  const name = labelOf(settings.get(), b);
  const go = await ask({
    title: `Run ${name}?`,
    body: 'Tap below to connect to the bed and start. Chrome only opens the Bluetooth picker after a tap.',
    buttons: [{ label: `Connect and run ${name}`, value: true, kind: 'primary' }, { label: 'Not now', value: false }],
  });
  if (go && await link.connect()) link.preset(b.id, codeOf(b));
})();
