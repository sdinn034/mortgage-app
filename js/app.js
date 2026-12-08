/* ============================================================
   App shell: backend selection, auth screen, router, navigation,
   event delegation (no inline JS → user text can never break a button).
   ============================================================ */
import { store } from './store.js';
import { esc, icon, toast, closeModal } from './ui.js';
import { actions, go } from './actions.js';
import dashboard from './pages/dashboard.js';
import money from './pages/money.js';
import mortgage from './pages/mortgage.js';
import property from './pages/property.js';
import settings from './pages/settings.js';
import { openTxnForm } from './pages/money.js';
import { initGestures } from './gestures.js';

const PAGES = { home: dashboard, money, mortgage, property, settings };
const NAV = [
  { page: 'home', icon: 'home', label: 'ראשי' },
  { page: 'money', icon: 'wallet', label: 'כסף' },
  { page: 'mortgage', icon: 'bank', label: 'משכנתא' },
  { page: 'property', icon: 'building', label: 'נכס' },
];

const $ = (s) => document.querySelector(s);
let route = { page: 'home', sub: '' };

/* ---------- theme ---------- */
const mq = window.matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const t = store.state.settings.theme || localStorage.getItem('mhm_theme') || 'auto';
  const dark = t === 'dark' || (t === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#0B1220' : '#F5F7FB';
  try { localStorage.setItem('mhm_theme', t); } catch (e) {}
}
mq.addEventListener?.('change', applyTheme);
applyTheme();

/* ---------- routing ---------- */
function parseHash() {
  const [page, sub] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: PAGES[page] ? page : 'home', sub: sub || '' };
}
window.addEventListener('hashchange', () => { route = parseHash(); closeModal(); render(true); });

/* ---------- render ---------- */
let raf = 0;
function scheduleRender() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => render(false)); }

function render(pageChanged) {
  if (!store.state.user) return;
  const main = $('#main');
  const page = PAGES[route.page];
  document.querySelectorAll('[data-nav]').forEach(b => {
    const on = b.dataset.nav === route.page;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#page-title').textContent = page.title;
  $('#fab').hidden = route.page === 'settings';
  if (!store.ready) { main.innerHTML = skeleton(); return; }
  const y = window.scrollY;
  const animate = pageChanged || firstData;
  firstData = false;
  main.innerHTML = `<div class="page ${animate ? 'page-in' : ''}">${page.render(route.sub)}</div>`;
  page.mount && page.mount(main, route.sub);
  if (animate) runCountUps(main);
  if (pageChanged) window.scrollTo(0, 0); else window.scrollTo(0, y);
}
let firstData = true;

/* numbers "run" up to their value when a page appears */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function runCountUps(root) {
  if (reduceMotion.matches) return;
  root.querySelectorAll('.countup .num').forEach(el => {
    const txt = el.textContent;
    const m = txt.match(/^([^\d]*)([\d,]+)(.*)$/);
    if (!m) return;
    const target = Number(m[2].replace(/,/g, ''));
    if (!target || target < 10) return;
    const t0 = performance.now(), dur = 700;
    const fmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = m[1] + fmt.format(Math.round(target * e)) + m[3];
      if (k < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = txt;
    };
    requestAnimationFrame(step);
  });
}

/* a loading placeholder shaped like the real page */
function skeleton() {
  const row = `<div class="sk-row"><i class="sk-ic"></i><span><i class="sk-line w60"></i><i class="sk-line w30"></i></span><i class="sk-line w20"></i></div>`;
  return `<div class="page skeleton">
    <div class="skel tall"></div>
    <div class="sk-card"><i class="sk-line w40"></i><div class="sk-stats"><i></i><i></i><i></i></div></div>
    <div class="sk-card"><i class="sk-line w30"></i>${row}${row}${row}${row}</div>
  </div>`;
}

function renderShell(user) {
  $('#nav-side').innerHTML = NAV.map(n => navBtn(n, 'side')).join('') +
    `<div class="side-spacer"></div>${navBtn({ page: 'settings', icon: 'settings', label: 'הגדרות' }, 'side')}`;
  $('#nav-tabs').innerHTML = NAV.map(n => navBtn(n, 'tab')).join('');
  $('#user-label').textContent = user.email || '';
  $('#demo-flag').hidden = store.backendName !== 'demo';
}
const navBtn = (n, kind) => `<a href="#/${n.page}" class="nav-${kind}" data-nav="${n.page}">${icon(n.icon, kind === 'tab' ? 23 : 20)}<span>${esc(n.label)}</span></a>`;

/* ---------- auth screen ---------- */
function showAuth() {
  $('#app').hidden = true;
  const a = $('#auth');
  a.hidden = false;
  a.innerHTML = `
    <div class="auth-card">
      <img src="icon-192.png" alt="" class="auth-logo" width="72" height="72"/>
      <h1>ניהול משכנתא ובית</h1>
      <p class="muted">הנתונים שלך, מסונכרנים בכל המכשירים</p>
      <form id="auth-form" class="stack" novalidate>
        <label class="field"><span class="field-label">אימייל</span><input type="email" name="email" autocomplete="email" required dir="ltr"/></label>
        <label class="field"><span class="field-label">סיסמה</span><input type="password" name="password" autocomplete="current-password" required dir="ltr"/></label>
        <button class="btn primary block" type="submit">כניסה</button>
        <div class="auth-links">
          <button type="button" class="link" data-auth="signup">יצירת חשבון</button>
          <button type="button" class="link" data-auth="reset">שכחתי סיסמה</button>
        </div>
        <div class="divider"><span>או</span></div>
        <button type="button" class="btn ghost block" data-auth="google">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 7.2-10.4 7.2-17.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>
          כניסה עם Google
        </button>
        <div class="auth-error" id="auth-error" role="alert"></div>
      </form>
    </div>`;
  const form = $('#auth-form');
  const errEl = $('#auth-error');
  const vals = () => ({ email: form.email.value.trim(), pass: form.password.value });
  const run = async (fn) => {
    errEl.textContent = '';
    form.classList.add('busy');
    try { await fn(); } catch (e) { errEl.textContent = authError(e.code); }
    form.classList.remove('busy');
  };
  form.addEventListener('submit', e => {
    e.preventDefault();
    const { email, pass } = vals();
    if (!email || !pass) { errEl.textContent = 'נא למלא אימייל וסיסמה'; return; }
    run(() => store.auth.signIn(email, pass));
  });
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-auth]'); if (!b) return;
    const { email, pass } = vals();
    if (b.dataset.auth === 'google') run(() => store.auth.google());
    if (b.dataset.auth === 'signup') {
      if (!email || pass.length < 6) { errEl.textContent = 'לחשבון חדש: אימייל וסיסמה של 6 תווים לפחות'; return; }
      run(() => store.auth.signUp(email, pass));
    }
    if (b.dataset.auth === 'reset') {
      if (!email) { errEl.textContent = 'הזן אימייל ואז לחץ שוב'; return; }
      run(async () => { await store.auth.reset(email); errEl.textContent = ''; toast('נשלח אליך מייל לאיפוס סיסמה'); });
    }
  });
}
function authError(code) {
  return ({
    'auth/invalid-credential': 'אימייל או סיסמה שגויים',
    'auth/user-not-found': 'משתמש לא נמצא',
    'auth/wrong-password': 'סיסמה שגויה',
    'auth/email-already-in-use': 'האימייל כבר רשום — נסה להתחבר',
    'auth/invalid-email': 'אימייל לא תקין',
    'auth/weak-password': 'סיסמה חלשה מדי (לפחות 6 תווים)',
    'auth/popup-closed-by-user': 'החלון נסגר',
    'auth/network-request-failed': 'אין חיבור לאינטרנט',
    'auth/too-many-requests': 'יותר מדי ניסיונות. נסה שוב בעוד כמה דקות',
    'auth/unauthorized-domain': 'הכתובת הזו לא מאושרת ב-Firebase (Authorized domains)',
  })[code] || 'שגיאה. נסה שוב.';
}

/* ---------- global event delegation ---------- */
function delegate(type, attr) {
  document.addEventListener(type, e => {
    const el = e.target.closest(`[${attr}]`);
    if (!el) return;
    const fn = actions[el.getAttribute(attr)];
    if (fn) { if (type === 'submit' || el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault(); fn(el, e); }
  });
}
delegate('click', 'data-click');
delegate('change', 'data-change');
delegate('input', 'data-input');
delegate('submit', 'data-submit');
actions.closeModal = closeModal;
actions._rerender = () => render(false);
actions.go = (el) => go(el.dataset.page, el.dataset.sub || '');

/* ---------- FAB: hide while scrolling down, show when scrolling up ---------- */
let lastY = 0;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  const fab = document.getElementById('fab');
  if (fab) fab.classList.toggle('fab-hide', y > lastY + 4 && y > 120);
  if (y < lastY - 4 || y < 120) fab && fab.classList.remove('fab-hide');
  document.querySelector('.topbar')?.classList.toggle('scrolled', y > 8);
  lastY = y;
}, { passive: true });

/* ---------- keyboard shortcuts (computer) ---------- */
export const SHORTCUTS = [
  ['N', 'תנועה חדשה'], ['/', 'חיפוש תנועות'], ['1–4', 'מעבר בין המסכים'], ['Esc', 'סגירת חלון'],
];
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target.tagName || '').toLowerCase();
  // Enter on a focusable table row = click
  if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-click]')) { e.target.click(); return; }
  if (['input', 'select', 'textarea'].includes(tag) || e.target.isContentEditable) return;
  if (!store.state.user || document.querySelector('.modal-overlay, .confirm-overlay')) return;
  const k = e.key.toLowerCase();
  if (k === 'n' || k === 'מ') { e.preventDefault(); openTxnForm({ type: 'expense' }); }
  else if (k === '/' || k === '.') {
    e.preventDefault();
    const focusSearch = () => document.querySelector('.search input')?.focus();
    if (route.page === 'money' && !route.sub) focusSearch(); else { go('money'); setTimeout(focusSearch, 80); }
  } else if (/^[1-4]$/.test(k)) go(NAV[Number(k) - 1].page);
});

let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => render(false), 250); });

/* ---------- online / offline ---------- */
function netState() { document.body.classList.toggle('offline', !navigator.onLine); }
window.addEventListener('online', netState); window.addEventListener('offline', netState); netState();

/* ---------- boot ---------- */
export async function boot() {
  const demo = new URLSearchParams(location.search).has('demo');
  let backend;
  try {
    backend = (await import(demo ? './backend-demo.js' : './backend-firebase.js')).default;
  } catch (e) {
    console.error(e);
    $('#splash').innerHTML = `<div class="splash-err">${icon('alert', 28)}<p>לא ניתן לטעון את האפליקציה.<br/>בדוק את החיבור לאינטרנט ונסה שוב.</p><button class="btn primary" onclick="location.reload()">נסה שוב</button></div>`;
    return;
  }
  store.onError(e => toast(e && e.code === 'permission-denied' ? 'אין הרשאה לשמור (בדוק התחברות)' : 'שגיאה בשמירה — נסה שוב', { kind: 'error' }));
  store.subscribe(() => { applyTheme(); scheduleRender(); });
  store.init(backend, user => {
    $('#splash').classList.add('hide');
    if (user) {
      $('#auth').hidden = true; $('#auth').innerHTML = '';
      $('#app').hidden = false;
      route = parseHash();
      renderShell(user);
      render(true);
    } else {
      showAuth();
    }
  });
  $('#fab').addEventListener('click', () => openTxnForm({ type: 'expense' }));
  $('#top-add').addEventListener('click', () => openTxnForm({ type: 'expense' }));
  initGestures({ onRefresh: () => new Promise(r => setTimeout(() => { location.reload(); r(); }, 350)) });
  $('#theme-toggle').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    store.saveSettings({ theme: dark ? 'light' : 'dark' });
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
