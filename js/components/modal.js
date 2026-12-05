// In-page dialog (HTML <dialog>, themed like the rest of the app) instead of browser alert()/confirm().
//   await ask({ title, body, buttons: [{ label, value, kind: 'primary' | 'danger' | '' }] }) → the clicked value
//   await tell(title, body)   → one OK button
//   await sure(title, body, okLabel, kind) → true / false
//   await choose({ title, tiles: [{ value, html, label }], current, vars }) → picked value (visual picker)
const dlg = document.getElementById('modal');

export function ask({ title, body = '', buttons = [{ label: 'OK', value: true, kind: 'primary' }] }) {
  dlg.querySelector('.modal-title').textContent = title;
  dlg.querySelector('.modal-body').textContent = body;
  const row = dlg.querySelector('.modal-actions');
  row.innerHTML = '';
  return new Promise(resolve => {
    const done = v => { dlg.close(); resolve(v); };
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = 'pbtn ' + (b.kind || '');
      el.textContent = b.label;
      el.addEventListener('click', () => done(b.value));
      row.appendChild(el);
    }
    dlg.oncancel = e => { e.preventDefault(); done(null); };          // back gesture / Esc
    dlg.onclick = e => { if (e.target === dlg) done(null); };         // tap outside
    dlg.showModal();
  });
}
export const tell = (title, body) => ask({ title, body });
export const sure = (title, body, okLabel = 'OK', kind = 'primary') =>
  ask({ title, body, buttons: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, kind }] }).then(v => v === true);

// A grid of visual tiles (previews) instead of a plain list. vars: CSS variables for the previews (e.g. a custom theme being edited).
export function choose({ title, body = '', tiles, current, vars = {} }) {
  dlg.querySelector('.modal-title').textContent = title;
  dlg.querySelector('.modal-body').textContent = body;
  const row = dlg.querySelector('.modal-actions');
  row.innerHTML = '';
  return new Promise(resolve => {
    const done = v => { dlg.close(); dlg.classList.remove('wide'); resolve(v); };
    const grid = document.createElement('div');
    grid.className = 'tile-grid';
    for (const [k, v] of Object.entries(vars)) grid.style.setProperty(k, v);
    for (const t of tiles) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'style-tile pick-tile' + (t.value === current ? ' current' : '');
      el.innerHTML = t.html + `<span class="sname">${t.label}</span>`;
      el.addEventListener('click', () => done(t.value));
      grid.appendChild(el);
    }
    row.appendChild(grid);
    const cancel = document.createElement('button');
    cancel.className = 'pbtn'; cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => done(null));
    row.appendChild(cancel);
    dlg.oncancel = e => { e.preventDefault(); done(null); };
    dlg.onclick = e => { if (e.target === dlg) done(null); };
    dlg.classList.add('wide');
    dlg.showModal();
    grid.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
  });
}
