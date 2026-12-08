/* ============================================================
   UI helpers: escaping, formatting, icons, modal, toast, confirm.
   Every piece of user text goes through esc() before reaching HTML.
   ============================================================ */

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const nf0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });

/** ₪ formatting. Whole shekels by default; agorot only when present and small. */
export function money(n, { approx = false, sign = false } = {}) {
  if (n === undefined || n === null || n === '' || isNaN(n)) return '—';
  const v = Number(n);
  const abs = Math.abs(v);
  const body = (abs % 1 && abs < 1000 ? nf2 : nf0).format(abs);
  const s = v < 0 ? '−' : (sign && v > 0 ? '+' : '');
  return `<bdi class="num">${approx ? '~' : ''}${s}₪${body}</bdi>`;
}
export const moneyPlain = (n) => (n == null || isNaN(n)) ? '—' : '₪' + nf0.format(Number(n));
export const pct = (n, d = 1) => `<bdi class="num">${Number(n).toFixed(d)}%</bdi>`;

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const thisMonth = () => todayISO().slice(0, 7);

export function toDate(d) {
  if (!d) return null;
  if (d.toDate) return d.toDate();
  if (d instanceof Date) return d;
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); }
  const x = new Date(d); return isNaN(x) ? null : x;
}
export function fmtDate(d, opts) {
  const x = toDate(d); if (!x) return '—';
  return x.toLocaleDateString('he-IL', opts || { day: 'numeric', month: 'numeric', year: '2-digit' });
}
export const fmtMonthYear = (d) => { const x = toDate(d); return x ? x.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' }) : '—'; };
export const monthName = (i, style = 'long') => new Date(2000, i, 1).toLocaleString('he-IL', { month: style });

export function timeAgo(d) {
  const x = toDate(d); if (!x) return '';
  const days = Math.floor((Date.now() - x.getTime()) / 86400000);
  if (days <= 0) return 'היום';
  if (days === 1) return 'אתמול';
  if (days < 30) return `לפני ${days} ימים`;
  const m = Math.floor(days / 30);
  if (m < 12) return m === 1 ? 'לפני חודש' : `לפני ${m} חודשים`;
  const y = Math.floor(m / 12);
  return y === 1 ? 'לפני שנה' : `לפני ${y} שנים`;
}
export const daysSince = (d) => { const x = toDate(d); return x ? Math.floor((Date.now() - x.getTime()) / 86400000) : Infinity; };

export function durationHe(months) {
  months = Math.max(0, Math.round(months));
  const y = Math.floor(months / 12), m = months % 12;
  const ys = y ? (y === 1 ? 'שנה' : y === 2 ? 'שנתיים' : `${y} שנים`) : '';
  const ms = m ? (m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`) : '';
  if (ys && ms) return `${ys} ו${/^\d/.test(ms) ? '-' : ''}${ms}`;
  return ys || ms || '0 חודשים';
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/* ---------------- icons (inline SVG, stroke-based) ---------------- */
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.3" fill="currentColor"/>',
  bank: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 21h18"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/><path d="M10 21v-3h4v3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17 5 12l5-5M5 12h11"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V8M7 13l5-5 5 5M5 4h14"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevron: '<path d="m15 18-6-6 6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17V11M13 17V7M18 17v-4"/>',
  receipt: '<path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5z"/><path d="M9 9h6M9 13h6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  swap: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M21 16l-4 4-4-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  flame: '<path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-4-9-1 3-3 4-3 4s-1-2-1-4c-2 2-4 5-4 9a6 6 0 0 0 6 6z"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2 2 0 0 1-3-3l7.5-7.5"/><path d="m14.5 6.5 3-3a4 4 0 0 1 3 3l-3 3"/>',
  hammer: '<path d="m14 7-9.5 9.5a2 2 0 0 0 3 3L17 10"/><path d="m12 5 3-3 6 6-3 3z"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.5 3 8 4.5 9 8 12 8zM12 8s1.5-5 4-3.5S15 8 12 8z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  sofa: '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z"/><path d="M5 18v2M19 18v2"/>',
  scale: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="m5 7-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  handshake: '<path d="m11 17 2 2a1.5 1.5 0 0 0 2-2l-3-3"/><path d="m14 14 2.5 2.5a1.5 1.5 0 0 0 2-2L14 10l-2 1a2 2 0 0 1-2.5-3L12 6h3l5 5M3 11l5-5h3"/><path d="M3 11l5.5 5.5a1.5 1.5 0 0 0 2-2"/>',
  coins: '<circle cx="9" cy="9" r="6"/><path d="M15.1 9.6A6 6 0 1 1 9.6 15.1"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5" fill="currentColor"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  dots: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L3 9M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.5L21 15M21 20v-5h-5"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  sort: '<path d="M8 4v16M4 8l4-4 4 4M16 20V4M20 16l-4 4-4-4"/>',
};
export function icon(name, size = 20, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

/* ---------------- toast ---------------- */
let toastTimer;
export function toast(msg, { undo, kind } = {}) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.className = 'toast ' + (kind || '');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button class="toast-undo">ביטול</button>' : ''}`;
  if (undo) t.querySelector('.toast-undo').onclick = () => { t.classList.remove('show'); undo(); };
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2600);
}

/* ---------------- modal (bottom sheet on mobile, dialog on desktop) ---------------- */
let modalStack = 0;
export function openModal(title, bodyHTML, { onMount, wide } = {}) {
  closeModal();
  const el = document.createElement('div');
  el.className = 'modal-overlay';
  el.id = 'active-modal';
  el.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-grip"></div>
      <div class="modal-head">
        <h2 class="modal-title">${esc(title)}</h2>
        <button class="icon-btn ghost" data-click="closeModal" aria-label="סגור">${icon('x')}</button>
      </div>
      <div class="modal-body">${bodyHTML}</div>
    </div>`;
  el.addEventListener('mousedown', e => { if (e.target === el) closeModal(); });
  document.body.appendChild(el);
  document.body.classList.add('modal-open');
  modalStack++;
  const first = el.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea');
  if (first && window.matchMedia('(min-width: 700px)').matches) setTimeout(() => first.focus(), 50);
  if (onMount) onMount(el);
  return el;
}
export function closeModal() {
  const m = document.getElementById('active-modal');
  if (m) { m.remove(); document.body.classList.remove('modal-open'); }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const c = document.querySelector('.confirm-overlay'); if (c) c.remove(); else closeModal(); } });

/* ---------------- confirm (promise) ---------------- */
export function confirmDialog(message, { title = 'אישור', confirmText = 'אישור', danger = false } = {}) {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'confirm-overlay';
    el.innerHTML = `
      <div class="confirm-box" role="alertdialog" aria-modal="true">
        <h3>${esc(title)}</h3>
        <p>${esc(message)}</p>
        <div class="row-actions">
          <button class="btn ghost" data-r="0">ביטול</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(confirmText)}</button>
        </div>
      </div>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (b || e.target === el) { el.remove(); resolve(b ? b.dataset.r === '1' : false); }
    });
    document.body.appendChild(el);
    el.querySelector('[data-r="1"]').focus();
  });
}

/* ---------------- forms ---------------- */
export function readForm(root) {
  const out = {};
  root.querySelectorAll('[name]').forEach(f => {
    if (f.type === 'checkbox') out[f.name] = f.checked;
    else if (f.type === 'radio') { if (f.checked) out[f.name] = f.value; }
    else if (f.type === 'number' || f.dataset.num != null) out[f.name] = f.value === '' ? null : Number(f.value);
    else out[f.name] = f.value.trim();
  });
  return out;
}
export const options = (list, selected) => list.map(o => {
  const [v, l] = Array.isArray(o) ? o : [o, o];
  return `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
}).join('');

export function field(label, inner, hint) {
  return `<label class="field"><span class="field-label">${esc(label)}</span>${inner}${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;
}
export function moneyInput(name, value, attrs = '') {
  return `<div class="input-money"><input type="number" name="${name}" inputmode="decimal" step="any" min="0" value="${value ?? ''}" placeholder="0" ${attrs}/><span>₪</span></div>`;
}

export function emptyState(ic, text, btnHTML = '') {
  return `<div class="empty">
    <div class="empty-art" aria-hidden="true"><i></i><i></i><i></i><span>${icon(ic, 34)}</span></div>
    <p>${esc(text)}</p>${btnHTML}</div>`;
}

/** Short vibration on supporting phones (Android). Silently ignored elsewhere. */
export function haptic(ms = 12) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

/** Wrap a money() value so it counts up when the page first appears. */
export const countUp = (html) => `<span class="countup">${html}</span>`;
