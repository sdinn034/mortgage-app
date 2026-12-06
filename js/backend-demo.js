/* ============================================================
   Demo backend — same interface as Firebase, data kept in this
   browser only (localStorage). Used for "?demo" previews/testing.
   ============================================================ */
const KEY = 'mhm_demo_v2';
const listeners = new Map(); // name -> Set(cb)
let settingsCbs = new Set();
let authCb = null;

const rid = () => Math.random().toString(36).slice(2, 12);
const nowIso = () => new Date().toISOString();

function seed() {
  const y = new Date().getFullYear();
  const m = (off) => { const d = new Date(); d.setMonth(d.getMonth() - off); return d.toISOString().slice(0, 7); };
  const tx = [];
  for (let i = 0; i <= 14; i++) {
    tx.push({ date: `${m(i)}-02`, type: 'expense', category: 'ארנונה', amount: 640 + (i % 3) * 15, description: '' });
    tx.push({ date: `${m(i)}-05`, type: 'expense', category: 'ועד בית', amount: 280, description: '' });
    if (i % 2 === 0) tx.push({ date: `${m(i)}-18`, type: 'expense', category: 'חשמל', amount: 420 + (i % 4) * 60, description: 'חשבון דו-חודשי' });
    if (i > 0) tx.push({ date: `${m(i)}-10`, type: 'income', category: 'משכורת', amount: 16500, description: '' });
  }
  tx.push({ date: `${m(9)}-20`, type: 'expense', category: 'תחזוקה', amount: 1850, description: 'החלפת דוד שמש' });
  tx.push({ date: `${m(30)}-01`, type: 'external', category: 'עזרה מההורים', amount: 120000, description: 'להון העצמי' });
  const data = {
    transactions: tx.map(t => ({ id: rid(), createdAt: nowIso(), ...t })),
    purchaseExpenses: [
      { id: rid(), date: `${y - 3}-03-01`, category: 'מס רכישה', amount: 31200, description: '' },
      { id: rid(), date: `${y - 3}-02-14`, category: 'עורך דין', amount: 12800, description: '0.5% + מע"מ' },
      { id: rid(), date: `${y - 3}-02-14`, category: 'תיווך', amount: 43000, description: '' },
      { id: rid(), date: `${y - 3}-05-10`, category: 'שיפוץ', amount: 78000, description: 'מטבח + אמבטיה' },
    ],
    properties: [{ id: 'p1', name: 'הדירה', purchasePrice: 2150000, purchaseDate: `${y - 3}-03-01`, ownCapital: 650000, currentValue: 2480000, notes: '4 חדרים', updatedAt: new Date(Date.now() - 86400000 * 120).toISOString() }],
    propertyValueHistory: [
      { id: rid(), date: `${y - 3}-03-01`, value: 2150000, note: 'מחיר רכישה' },
      { id: rid(), date: `${y - 2}-06-01`, value: 2260000, note: 'הערכת שמאי' },
      { id: rid(), date: `${y - 1}-04-01`, value: 2390000, note: 'עסקאות בבניין' },
      { id: rid(), date: `${y}-08-01`, value: 2480000, note: '' },
    ],
    mortgageHistory: [],
    mortgageTracks: [
      { id: 't1', name: 'פריים', kind: 'prime', amount: 500000, rate: 5.5, months: 300, startDate: `${y - 3}-03-10`, method: 'spitzer', anchors: [] },
      { id: 't2', name: 'קל"צ', kind: 'fixed', amount: 500000, rate: 4.9, months: 300, startDate: `${y - 3}-03-10`, method: 'spitzer', anchors: [] },
      { id: 't3', name: 'ק"צ', kind: 'fixedLinked', amount: 500000, rate: 3.4, months: 300, startDate: `${y - 3}-03-10`, method: 'spitzer', anchors: [] },
    ],
    recurring: [
      { id: 'rmort', type: 'expense', category: 'משכנתא', amount: 9150, description: 'חיוב חודשי', day: 10, startMonth: m(14), active: true, skipped: [] },
    ],
    settings: { theme: 'auto', inflation: 2.5, migratedV2: true, customCats: { income: [], expense: [], external: [], purchase: [] } },
  };
  return data;
}

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return s; } catch (e) {}
  const s = seed(); save(s); return s;
}
function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
let state = load();

function emit(name) {
  setTimeout(() => {
    if (name === 'settings') settingsCbs.forEach(cb => cb(state.settings || null));
    else (listeners.get(name) || []).forEach(cb => cb([...(state[name] || [])]));
  }, 0);
}

export default {
  name: 'demo',
  onAuth(cb) { authCb = cb; setTimeout(() => cb(localStorage.getItem(KEY + '_out') ? null : { uid: 'demo', email: 'מצב הדגמה' }), 50); },
  async signIn() { localStorage.removeItem(KEY + '_out'); authCb({ uid: 'demo', email: 'מצב הדגמה' }); },
  async signUp() { return this.signIn(); },
  async google() { return this.signIn(); },
  async resetPassword() {},
  async signOut() { localStorage.setItem(KEY + '_out', '1'); authCb(null); },
  watch(name, cb) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(cb); emit(name);
    return () => listeners.get(name).delete(cb);
  },
  watchSettings(cb) { settingsCbs.add(cb); emit('settings'); return () => settingsCbs.delete(cb); },
  async add(name, data) { const id = rid(); (state[name] ||= []).push({ ...data, id, createdAt: nowIso(), updatedAt: nowIso() }); save(state); emit(name); return id; },
  async set(name, id, data) { state[name] = (state[name] || []).filter(d => d.id !== id); state[name].push({ ...data, id, createdAt: nowIso(), updatedAt: nowIso() }); save(state); emit(name); },
  async update(name, id, data) { state[name] = (state[name] || []).map(d => d.id === id ? { ...d, ...data, updatedAt: nowIso() } : d); save(state); emit(name); },
  async remove(name, id) { state[name] = (state[name] || []).filter(d => d.id !== id); save(state); emit(name); },
  async saveSettings(s) { state.settings = { ...(state.settings || {}), ...JSON.parse(JSON.stringify(s)) }; save(state); emit('settings'); },
  async bulk(collections, { wipe = false } = {}) {
    for (const [name, docs] of Object.entries(collections)) {
      if (wipe) state[name] = [];
      for (const d of docs || []) {
        const id = d.id || rid();
        state[name] = (state[name] || []).filter(x => x.id !== id);
        state[name].push({ ...d, id, createdAt: nowIso(), updatedAt: nowIso() });
      }
      emit(name);
    }
    save(state);
  },
  resetDemo() { localStorage.removeItem(KEY); state = load(); },
};
