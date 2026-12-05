// In-page dialog (HTML <dialog>, themed like the rest of the app) instead of browser alert()/confirm().
//   await ask({ title, body, buttons: [{ label, value, kind: 'primary' | 'danger' | '' }] }) → the clicked value
//   await tell(title, body)   → one OK button
//   await sure(title, body, okLabel, kind) → true / false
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
