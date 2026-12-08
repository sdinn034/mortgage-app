/* ============================================================
   Touch gestures (phones only):
   • swipe a transaction row toward the right → duplicate / delete
   • pull down at the top of the page → refresh
   ============================================================ */
import { haptic } from './ui.js';

const ACTS_W = 148;      // width of the revealed actions
let open = null;         // the row that is currently swiped open

function closeOpen(except) {
  if (open && open !== except) { open.style.transform = ''; open.classList.remove('is-open'); open = null; }
}

export function initGestures({ onRefresh }) {
  if (!('ontouchstart' in window)) return;

  /* ---------- swipe rows ---------- */
  let row = null, sx = 0, sy = 0, dx = 0, base = 0, mode = '';
  document.addEventListener('touchstart', e => {
    const fg = e.target.closest('.swipe-fg');
    if (!fg) { if (!e.target.closest('.swipe-acts')) closeOpen(); return; }
    closeOpen(fg);
    row = fg; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; mode = '';
    base = fg.classList.contains('is-open') ? ACTS_W : 0;
    fg.style.transition = 'none';
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!row) return;
    const x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
    if (!mode) { if (Math.abs(x) < 8 && Math.abs(y) < 8) return; mode = Math.abs(x) > Math.abs(y) ? 'h' : 'v'; }
    if (mode !== 'h') return;
    row.parentElement.classList.add('dragging');
    dx = Math.max(0, Math.min(ACTS_W + 40, base + x));
    row.style.transform = `translateX(${dx}px)`;
  }, { passive: true });

  document.addEventListener('touchend', () => {
    if (!row) return;
    row.style.transition = '';
    const parent = row.parentElement;
    setTimeout(() => parent.classList.remove('dragging'), 300);
    if (mode === 'h') {
      const opened = dx > ACTS_W / 2;
      row.style.transform = opened ? `translateX(${ACTS_W}px)` : '';
      row.classList.toggle('is-open', opened);
      if (opened && !base) haptic(8);
      open = opened ? row : null;
      // a swipe must not also open the edit form
      const r = row;
      r.dataset.swiped = '1';
      setTimeout(() => delete r.dataset.swiped, 350);
    }
    row = null; mode = '';
  });

  // tapping an open row closes it instead of opening it
  document.addEventListener('click', e => {
    const fg = e.target.closest('.swipe-fg');
    if (fg && (fg.dataset.swiped || fg.classList.contains('is-open'))) {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!fg.dataset.swiped) closeOpen();
    }
  }, true);

  /* ---------- pull to refresh ---------- */
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.5-4.5L3 9M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.5L21 15M21 20v-5h-5"/></svg>';
  document.body.appendChild(ind);
  const LIMIT = 72;
  let py = null, pull = 0;
  document.addEventListener('touchstart', e => {
    if (window.scrollY > 0 || document.querySelector('.modal-overlay, .confirm-overlay') || e.target.closest('.swipe-fg, .chart, input, select, textarea')) { py = null; return; }
    py = e.touches[0].clientY; pull = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (py == null) return;
    pull = Math.max(0, (e.touches[0].clientY - py) * 0.5);
    if (window.scrollY > 0) { pull = 0; }
    ind.style.transition = 'none';
    ind.style.transform = `translate(-50%, ${Math.min(pull, LIMIT + 20) - 50}px) rotate(${pull * 4}deg)`;
    ind.style.opacity = Math.min(1, pull / LIMIT);
    ind.classList.toggle('ready', pull >= LIMIT);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (py == null) return;
    py = null;
    ind.style.transition = '';
    if (pull >= LIMIT) {
      haptic(10);
      ind.classList.add('spin');
      ind.style.transform = `translate(-50%, ${LIMIT - 40}px)`;
      Promise.resolve(onRefresh()).finally(() => setTimeout(() => {
        ind.classList.remove('spin', 'ready'); ind.style.transform = ''; ind.style.opacity = 0;
      }, 500));
    } else {
      ind.style.transform = ''; ind.style.opacity = 0; ind.classList.remove('ready');
    }
    pull = 0;
  });
}
