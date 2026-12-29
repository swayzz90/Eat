// Kleine Bausteine für die Oberfläche. h`...` maskiert alle eingesetzten Werte, damit Produktnamen aus dem Netz kein HTML einschleusen.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const safe = v => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(safe).join('') : v === null || v === undefined || v === false ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));
export const h = (parts, ...values) => new Html(parts.reduce((a, p, i) => a + safe(values[i - 1]) + p));

const ICONS = {
  home: '<path d="M4 10.500 12 4l8 6.500V19a1 1 0 0 1-1 1h-4.500v-5.500h-5V20H5a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8.500 6.500H20M8.500 12H20M8.500 17.500H20M4.200 6.500h.1M4.200 12h.1M4.200 17.500h.1"/>',
  book: '<path d="M12 6.500C10.500 5 8 4.500 4 4.500V18c4 0 6.500.5 8 2 1.500-1.500 4-2 8-2V4.500c-4 0-6.500.5-8 2zM12 6.500V20"/>',
  chart: '<path d="M4 20h16M6.500 16.500v-5M12 16.500V5M17.500 16.500v-8"/>',
  goal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.500"/><circle cx="12" cy="12" r="1"/>',
  scan: '<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M8 9v6M11 9v6M13.500 9v6M16 9v6"/>',
  cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.500h1.500a2.500 2.500 0 0 1 0 5H15.700M8 3.500v2.200M12.500 3.500v2.200"/>',
  fork: '<path d="M7 3.500v5a2.500 2.500 0 0 0 5 0v-5M9.500 3.500V20.500M17 20.500v-7M17 13.500c-2 0-2.500-2-2.500-4.500 0-3 1-5 2.500-5.500z"/>',
  bowl: '<path d="M3.500 11h17a8.500 8.500 0 0 1-5.500 8h-6a8.500 8.500 0 0 1-5.500-8zM7 11c0-3 2-5 5-5s5 2 5 5M12 6V4"/>',
  apple: '<path d="M12 8c-2-1.700-7-1.500-7 4.500 0 4.500 3 8 5 8 .9 0 1.300-.5 2-.5s1.100.5 2 .5c2 0 5-3.500 5-8 0-6-5-6.200-7-4.500zM12 8c0-2 .8-3.500 2.500-4.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>', right: '<path d="M9.500 6l6 6-6 6"/>',
  star: '<path d="m12 4 2.500 5.100 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
  drop: '<path d="M12 3.500c3.500 4.200 5.500 7 5.500 10a5.500 5.500 0 0 1-11 0c0-3 2-5.800 5.500-10z"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9.500a5.500 5.500 0 0 1 8 0l-2.200 2.300a2.500 2.500 0 0 0-3.600 0z"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 11v5M13.500 11v5"/>',
  cal: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  move: '<path d="M7 7.500v9M4 9.500v5M17 7.500v9M20 9.500v5M7 12h10"/>',
  steps: '<path d="M8 4c2 0 3 2 3 4.500S10 13 10 13H6.500S5 10.500 5 8s1-4 3-4zM6.500 15.500H10V17a1.750 1.750 0 0 1-3.500 0zM16 7c2 0 3 1.500 3 4s-1.500 5-1.500 5H14s-1-2-1-4.500S14 7 16 7zM14 18.500h3.500V20A1.750 1.750 0 0 1 14 20z"/>',
  gear: '<path d="M10.300 3.500h3.400l.5 2.300 1.600.9 2.200-.7 1.700 3-1.700 1.500v1.900l1.700 1.500-1.700 3-2.200-.7-1.600.9-.5 2.400h-3.400l-.5-2.400-1.6-.9-2.2.7-1.700-3 1.700-1.500v-1.900L4.300 9 6 6l2.200.7 1.600-.9z"/><circle cx="12" cy="12" r="2.800"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="m4.500 16 4.500-4.500 4 4 2.500-2.500 4 4"/><circle cx="15" cy="9.500" r="1.200"/>',
};
export const icon = n => new Html(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`);

const FORMAT = [0, 1, 2].map(d => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, useGrouping: true }));
export const nf = (x, d = 0) => FORMAT[d].format(x);
// Kleine Mengen mit einer Nachkommastelle, große ohne
export const gf = x => nf(x, x < 10 ? 1 : 0);
export const kg = x => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
// Liest Zahlen so, wie man sie auf Deutsch tippt: 1,5 und 1.5 sind gleich, leer oder unlesbar ist null.
export function parse(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : null;
}

export function ring(share, size, width, inner = '') {
  const r = (size - width) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, share));
  return h`<span class="ring" style="width:${size}px;height:${size}px"><svg class="r" width="${size}" height="${size}" stroke-width="${width}" aria-hidden="true"><circle class="t" cx="${size / 2}" cy="${size / 2}" r="${r}"/>${v > 0 && h`<circle class="v" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}"/>`}</svg>${inner}</span>`;
}
export const meter = (share, cls = '') => h`<div class="meter ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></div>`;

let timer;
export function toast(text, action, run) {
  const el = document.getElementById('toast');
  el.innerHTML = h`<span>${text}</span>${action && h`<button type="button">${action}</button>`}`;
  const hide = () => el.classList.remove('on');
  if (action) el.querySelector('button').onclick = () => { hide(); run(); };
  el.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(hide, action ? 6000 : 3200);
}

// Rückfrage. Liefert true/false, mit Eingabefeld den Text oder null.
// onOk läuft noch im Tipp selbst, das braucht das Teilen-Menü des iPhones.
export function ask({ title, text = '', ok, cancel = 'Abbrechen', input = null, onOk = null }) {
  const d = document.getElementById('ask');
  d.innerHTML = h`<form method="dialog"><h2>${title}</h2>${text && h`<p>${text}</p>`}${input && h`<label class="field">${input.label}<input name="v" value="${input.value ?? ''}" type="${input.type || 'text'}" ${input.mode && h`inputmode="${input.mode}"`} maxlength="60" autocomplete="off"></label>`}<div class="acts">${cancel && h`<button class="btn soft" value="no" type="button">${cancel}</button>`}<button class="btn" value="yes">${ok}</button></div></form>`;
  return new Promise(res => {
    let answer = input ? null : false;
    d.querySelector('form').onsubmit = () => { answer = input ? d.querySelector('input').value.trim() : true; onOk?.(); };
    const no = d.querySelector('[value=no]');
    if (no) no.onclick = () => d.close();
    d.onclose = () => res(answer);
    d.showModal();
    if (input) d.querySelector('input').select();
  });
}
