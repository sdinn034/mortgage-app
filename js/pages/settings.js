/* ============================================================
   Settings — appearance, calculations, categories, backup, account
   ============================================================ */
import { store, COLLECTIONS, CATS } from '../store.js';
import { actions } from '../actions.js';
import { esc, icon, toast, confirmDialog, todayISO } from '../ui.js';
import { download } from './money.js';

export const APP_VERSION = '2.0.0';
const TYPE_NAMES = { expense: 'הוצאות', income: 'הכנסות', external: 'חיצוני', purchase: 'עלויות רכישה' };

export default {
  title: 'הגדרות',
  render() {
    const s = store.state.settings;
    const cats = Object.keys(TYPE_NAMES).map(type => {
      const custom = (s.customCats && s.customCats[type]) || [];
      return `
        <div class="cat-block">
          <b>${TYPE_NAMES[type]}</b>
          <div class="chips wrap">
            ${CATS[type].map(c => `<span class="chip static">${esc(c)}</span>`).join('')}
            ${custom.map(c => `<span class="chip custom">${esc(c)}<button data-click="delCat" data-type="${type}" data-cat="${esc(c)}" aria-label="הסר ${esc(c)}">${icon('x', 12)}</button></span>`).join('')}
          </div>
          <form class="inline-add" data-submit="addCat" data-type="${type}">
            <input type="text" name="cat" placeholder="קטגוריה חדשה" maxlength="30" aria-label="קטגוריה חדשה ל${TYPE_NAMES[type]}"/>
            <button class="btn ghost sm" type="submit">${icon('plus', 16)}</button>
          </form>
        </div>`;
    }).join('');

    return `
      <div class="section-head"><h2>תצוגה</h2></div>
      <div class="card">
        <div class="set-row">
          <span><b>ערכת צבעים</b><small>"אוטומטי" לפי הגדרות המכשיר</small></span>
          <div class="segmented sm">
            ${[['auto', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']].map(([v, l]) => `<button class="${s.theme === v ? 'on' : ''}" data-click="setTheme" data-v="${v}">${l}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="section-head"><h2>חישובים</h2></div>
      <div class="card">
        <label class="set-row">
          <span><b>כספים חיצוניים כהכנסה</b><small>לספור עזרה מההורים / הלוואות משפחתיות בחישוב הנטו</small></span>
          <span class="switch"><input type="checkbox" ${s.externalAsIncome ? 'checked' : ''} data-change="setExtIncome"/><i></i></span>
        </label>
        <label class="set-row">
          <span><b>הנחת מדד שנתית</b><small>למסלולי משכנתא צמודים בלבד</small></span>
          <span class="input-suffix"><input type="number" step="0.1" min="-5" max="20" value="${esc(String(s.inflation))}" data-change="setInflation"/><span>%</span></span>
        </label>
      </div>

      <div class="section-head"><h2>קטגוריות</h2></div>
      <div class="card">${cats}</div>

      <div class="section-head"><h2>גיבוי</h2></div>
      <div class="card">
        <p class="small muted">הנתונים נשמרים ומסונכרנים אוטומטית בחשבון שלך. גיבוי לקובץ הוא שכבת ביטחון נוספת — מומלץ מדי פעם.</p>
        <div class="btn-col">
          <button class="btn ghost" data-click="exportJSON">${icon('download', 18)} הורדת גיבוי מלא (JSON)</button>
          <button class="btn ghost" data-click="exportCSV">${icon('file', 18)} ייצוא תנועות לאקסל (CSV)</button>
          <label class="btn ghost file-btn">${icon('upload', 18)} שחזור מגיבוי…<input type="file" accept=".json,application/json" data-change="importJSON" hidden/></label>
        </div>
      </div>

      ${store.canRecopy ? `
      <div class="section-head"><h2>הגרסה הקודמת</h2></div>
      <div class="card">
        <p class="small muted">הגרסה החדשה שומרת את הנתונים בנפרד, והאפליקציה הישנה לא מושפעת ממנה. בכניסה הראשונה הועתקו אליה הנתונים מהגרסה הישנה. אם המשכת להזין נתונים באפליקציה הישנה — אפשר להעתיק שוב.</p>
        <button class="btn ghost" data-click="recopyV1">${icon('download', 18)} העתקה מחדש מהגרסה הישנה</button>
      </div>` : ''}

      <div class="section-head"><h2>חשבון</h2></div>
      <div class="card">
        <div class="set-row"><span><b>מחובר כ־</b><small dir="ltr">${esc(store.state.user?.email || '')}</small></span>
          <button class="btn ghost sm" data-click="signOut">${icon('logout', 16)} יציאה</button></div>
      </div>
      <p class="center muted small">גרסה ${APP_VERSION}</p>`;
  },
};

Object.assign(actions, {
  setTheme: (el) => store.saveSettings({ theme: el.dataset.v }),
  setExtIncome: (el) => store.saveSettings({ externalAsIncome: el.checked }),
  setInflation: (el) => {
    const n = Number(el.value);
    if (isNaN(n) || n < -5 || n > 20) { toast('ערך לא תקין'); return; }
    store.saveSettings({ inflation: n });
    toast('נשמר');
  },
  addCat(form) {
    const type = form.dataset.type;
    const name = form.cat.value.trim();
    if (!name) return;
    if (store.cats(type).includes(name)) return toast('הקטגוריה כבר קיימת');
    const cc = structuredClone(store.state.settings.customCats || {});
    (cc[type] ||= []).push(name);
    store.saveSettings({ customCats: cc });
  },
  delCat(el) {
    const { type, cat } = el.dataset;
    const cc = structuredClone(store.state.settings.customCats || {});
    cc[type] = (cc[type] || []).filter(c => c !== cat);
    store.saveSettings({ customCats: cc });
  },
  signOut: () => store.auth.signOut(),
  async recopyV1() {
    const ok = await confirmDialog('התנועות, פרטי הנכס, היסטוריית השווי, עלויות הרכישה והיתרות בגרסה הזו יוחלפו בעותק עדכני מהגרסה הישנה. מסלולי משכנתא ותנועות קבועות שהגדרת כאן יישארו. האפליקציה הישנה לא משתנה.', { title: 'העתקה מחדש', confirmText: 'העתקה', danger: true });
    if (!ok) return;
    try { const n = await store.recopyFromV1(); toast(`הועתקו ${n} רשומות`); } catch (e) {}
  },

  exportJSON() {
    const backup = { _app: 'mortgage-home-manager', _version: APP_VERSION, _exported: new Date().toISOString(), _settings: store.state.settings };
    COLLECTIONS.forEach(c => { backup[c] = store.state[c]; });
    const str = JSON.stringify(backup, (k, v) => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v), 2);
    download(str, `mortgage_backup_${todayISO()}.json`, 'application/json');
    toast('הגיבוי הורד');
  },

  async importJSON(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    let backup;
    try { backup = JSON.parse(await file.text()); } catch (e) { return toast('הקובץ לא תקין', { kind: 'error' }); }
    const cols = {};
    let count = 0;
    for (const c of COLLECTIONS) {
      if (Array.isArray(backup[c])) {
        cols[c] = backup[c].filter(d => d && typeof d === 'object').map(sanitizeDoc);
        count += cols[c].length;
      }
    }
    if (!count) return toast('לא נמצאו נתונים בקובץ', { kind: 'error' });
    const replace = await confirmDialog(
      `נמצאו ${count} רשומות. "החלפה מלאה" מוחקת את כל הנתונים הנוכחיים ומשחזרת את הקובץ. "ביטול" ישאיר הכל כמו שהוא.`,
      { title: 'שחזור מגיבוי', confirmText: 'החלפה מלאה', danger: true });
    if (!replace) return;
    try {
      toast('משחזר…');
      await store.bulk(cols, { wipe: true });
      if (backup._settings && typeof backup._settings === 'object') {
        const { theme, externalAsIncome, inflation, customCats, mortgageEstimate, mortgageMode } = backup._settings;
        await store.saveSettings(JSON.parse(JSON.stringify({ theme, externalAsIncome, inflation, customCats, mortgageEstimate, mortgageMode, migratedV2: !!backup._version })));
      }
      toast('השחזור הושלם');
    } catch (e) { /* store already shows an error toast */ }
  },
});

/** Keep only plain JSON values; strings are length-limited. */
function sanitizeDoc(d) {
  const out = {};
  for (const [k, v] of Object.entries(d)) {
    if (k === 'createdAt' || k === 'updatedAt') continue;
    if (typeof v === 'string') out[k] = v.slice(0, 2000);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice(0, 500).map(x => (x && typeof x === 'object' ? sanitizeDoc(x) : x));
  }
  return out;
}
