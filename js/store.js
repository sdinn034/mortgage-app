/* ============================================================
   Store — single source of truth. Live-synced from the backend
   (real-time listeners), so every device sees changes instantly
   and screens never re-download data on navigation.
   ============================================================ */
import { loanStatus, isTrackValid } from './mortgage.js';
import { dueTransactions, rulesFromLegacy, legacyKeySet } from './recurring.js';
import { todayISO } from './ui.js';

export const COLLECTIONS = ['transactions', 'purchaseExpenses', 'properties', 'propertyValueHistory', 'mortgageHistory', 'mortgageTracks', 'recurring'];

export const CATS = {
  income:   ['משכורת', 'שכירות', 'בונוס', 'אחר'],
  expense:  ['משכנתא', 'ארנונה', 'ועד בית', 'ביטוח', 'חשמל', 'מים', 'גז', 'תחזוקה', 'שיפוץ', 'אחר'],
  external: ['עזרה מההורים', 'הלוואה משפחתית', 'מתנה', 'החזר להורים', 'אחר'],
  purchase: ['עורך דין', 'תיווך', 'מס רכישה', 'שמאי', 'יועץ משכנתא', 'שיפוץ', 'ריהוט', 'אחר'],
};
export const TYPE_LABEL = { income: 'הכנסה', expense: 'הוצאה', external: 'חיצוני' };
export const MORTGAGE_CAT = 'משכנתא';
export const IMPROVEMENT_CAT = 'שיפוץ';

const DEFAULT_SETTINGS = {
  theme: 'auto',              // 'auto' | 'light' | 'dark'
  externalAsIncome: false,
  inflation: 2.5,             // assumed annual CPI % for linked tracks
  customCats: { income: [], expense: [], external: [], purchase: [] },
  migratedV2: false,
};

const state = {
  user: null,
  loaded: new Set(),
  settings: structuredClone(DEFAULT_SETTINGS),
  ...Object.fromEntries(COLLECTIONS.map(c => [c, []])),
};
let backend = null;
let version = 0;
let derivedCache = null;
const subs = new Set();
let unsubs = [];
let onErrorCb = () => {};

function notify() { version++; derivedCache = null; subs.forEach(fn => fn()); }

export const store = {
  state,
  get ready() { return COLLECTIONS.every(c => state.loaded.has(c)) && state.loaded.has('settings'); },
  get backendName() { return backend && backend.name; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  onError(fn) { onErrorCb = fn; },

  init(b, onAuthChange) {
    backend = b;
    backend.onAuth(user => {
      unsubs.forEach(u => u && u()); unsubs = [];
      state.user = user;
      state.loaded = new Set();
      COLLECTIONS.forEach(c => (state[c] = []));
      state.settings = structuredClone(DEFAULT_SETTINGS);
      if (user) {
        onAuthChange(user);
        const start = () => {
          if (state.user !== user) return; // signed out meanwhile
          for (const c of COLLECTIONS) {
            unsubs.push(backend.watch(c, list => { state[c] = list; state.loaded.add(c); notify(); afterLoad(); }, err));
          }
          unsubs.push(backend.watchSettings(s => { state.settings = normalizeSettings(s); state.loaded.add('settings'); notify(); afterLoad(); }, err));
        };
        Promise.resolve(backend.prepare ? backend.prepare() : null).finally(start);
      } else {
        onAuthChange(user);
      }
      notify();
    });
  },

  auth: {
    signIn: (e, p) => backend.signIn(e, p),
    signUp: (e, p) => backend.signUp(e, p),
    google: () => backend.google(),
    reset: (e) => backend.resetPassword(e),
    signOut: () => backend.signOut(),
  },

  add: (c, d) => guard(backend.add(c, d)),
  set: (c, id, d) => guard(backend.set(c, id, d)),
  update: (c, id, d) => guard(backend.update(c, id, d)),
  remove: (c, id) => guard(backend.remove(c, id)),
  bulk: (cols, opts) => guard(backend.bulk(cols, opts)),
  get canRecopy() { return !!(backend && backend.recopyFromV1); },
  recopyFromV1: () => guard(backend.recopyFromV1()),
  async saveSettings(patch) {
    Object.assign(state.settings, patch);
    notify();
    return guard(backend.saveSettings(patch));
  },

  cats(type) {
    const base = CATS[type] || [];
    const custom = (state.settings.customCats && state.settings.customCats[type]) || [];
    return [...base, ...custom.filter(c => !base.includes(c))];
  },

  /** Derived numbers used by several screens (memoized per data version). */
  derived() {
    if (derivedCache && derivedCache.v === version) return derivedCache.d;
    const s = state;
    const sum = (arr) => arr.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    const property = [...s.properties].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0] || null;
    const valueHistory = [...s.propertyValueHistory].filter(h => h.date).sort((a, b) => a.date.localeCompare(b.date));
    const lastValue = valueHistory[valueHistory.length - 1];
    const value = property && Number(property.currentValue) ? Number(property.currentValue) : (lastValue ? Number(lastValue.value) : 0);
    const valueUpdated = lastValue ? lastValue.date : (property && property.updatedAt);

    const tracks = s.mortgageTracks.filter(isTrackValid);
    const loan = tracks.length ? loanStatus(tracks, todayISO(), { inflation: s.settings.inflation }) : null;
    const manualHist = [...s.mortgageHistory].filter(m => m.date).sort((a, b) => a.date.localeCompare(b.date));
    const lastManual = manualHist[manualHist.length - 1] || null;
    let mortgage = null;
    if (loan) mortgage = { balance: loan.balance, approx: true, source: 'tracks', loan, updated: newestAnchor(tracks) || (lastManual && lastManual.date) };
    else if (lastManual) mortgage = { balance: Number(lastManual.remainingBalance) || 0, approx: false, source: 'manual', updated: lastManual.date };

    const purchaseCosts = sum(s.purchaseExpenses);
    const improvements = sum(s.transactions.filter(t => t.type === 'expense' && t.category === IMPROVEMENT_CAT));
    const purchasePrice = property ? Number(property.purchasePrice) || 0 : 0;
    const costBasis = purchasePrice ? purchasePrice + purchaseCosts + improvements : 0;
    const mortgagePaid = sum(s.transactions.filter(t => t.type === 'expense' && t.category === MORTGAGE_CAT));

    const d = {
      property, value, valueUpdated, valueHistory,
      tracks, loan, mortgage, manualHist,
      equity: mortgage && value ? value - mortgage.balance : null,
      purchasePrice, purchaseCosts, improvements, costBasis,
      paperGain: costBasis && value ? value - costBasis : null,
      mortgagePaid,
    };
    derivedCache = { v: version, d };
    return d;
  },
};

function newestAnchor(tracks) {
  let best = null;
  tracks.forEach(t => (t.anchors || []).forEach(a => { if (a.date && (!best || a.date > best)) best = a.date; }));
  return best;
}

function normalizeSettings(s) {
  const out = { ...structuredClone(DEFAULT_SETTINGS), ...(s || {}) };
  out.customCats = { ...DEFAULT_SETTINGS.customCats, ...((s && s.customCats) || {}) };
  if (!['auto', 'light', 'dark'].includes(out.theme)) out.theme = 'auto'; // old 'photos' / 'existing'
  if (out.inflation == null || isNaN(out.inflation)) out.inflation = 2.5;
  return out;
}

function err(e) { console.error(e); onErrorCb(e); }
async function guard(p) {
  try { return await p; } catch (e) { err(e); throw e; }
}

/* ---------- one-time migration from v1 + recurring generation ---------- */
let migrating = false;
let lastRecurringRun = '';
async function afterLoad() {
  if (!store.ready || !state.user) return;
  if (!state.settings.migratedV2 && !migrating) {
    migrating = true;
    try {
      // 1. old "estimate" mortgage settings → one track
      const est = state.settings.mortgageEstimate;
      if (!state.mortgageTracks.length && est && Number(est.principal) && Number(est.years) && est.startDate) {
        await backend.add('mortgageTracks', {
          name: 'משכנתא (מהגרסה הקודמת)', kind: 'other', amount: Number(est.principal), rate: Number(est.rate) || 0,
          months: Math.round(Number(est.years) * 12), startDate: est.startDate, method: 'spitzer', anchors: [],
        });
      }
      // 2. old "recurring: true" transactions → real recurring rules
      if (!state.recurring.length) {
        for (const r of rulesFromLegacy(state.transactions)) await backend.add('recurring', r);
      }
      await backend.saveSettings({ migratedV2: true });
    } catch (e) { err(e); }
    migrating = false;
    return;
  }
  runRecurring();
}

let recurringBusy = false;
export async function runRecurring(force = false) {
  if (recurringBusy || !store.ready) return 0;
  const key = todayISO() + ':' + state.recurring.map(r => r.id + (r.updatedAt?.seconds || r.updatedAt || '')).join(',');
  if (!force && key === lastRecurringRun) return 0;
  lastRecurringRun = key;
  const due = dueTransactions(state.recurring, new Set(state.transactions.map(t => t.id)), legacyKeySet(state.transactions), new Date());
  if (!due.length) return 0;
  recurringBusy = true;
  try { await backend.bulk({ transactions: due.map(d => ({ id: d.id, ...d.data })) }); }
  catch (e) { err(e); }
  recurringBusy = false;
  return due.length;
}
