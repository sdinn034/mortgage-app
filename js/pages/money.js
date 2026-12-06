/* ============================================================
   Money: transactions · reports · recurring rules
   ============================================================ */
import { store, TYPE_LABEL, runRecurring } from '../store.js';
import { actions } from '../actions.js';
import {
  esc, money, icon, fmtDate, todayISO, thisMonth, monthName, openModal, closeModal, toast,
  confirmDialog, readForm, options, field, moneyInput, emptyState, toDate, fmtMonthYear,
} from '../ui.js';
import { barChart } from '../charts.js';
import { dateFor, nextYm } from '../recurring.js';

const TYPES = ['expense', 'income', 'external'];
const TYPE_ICON = { income: 'arrowDown', expense: 'arrowUp', external: 'swap' };
let filter = { q: '', type: '', category: '', month: '' };
let reportYear = String(new Date().getFullYear());
let monthsShown = 4;

const sum = (a) => a.reduce((s, t) => s + (Number(t.amount) || 0), 0);
const amountClass = (type) => type === 'income' ? 'pos' : type === 'external' ? 'ext' : 'neg';

/* ---------------- shared row ---------------- */
export function txnRow(t) {
  return `
    <button class="txn" data-click="editTxn" data-id="${esc(t.id)}">
      <span class="txn-ic ${amountClass(t.type)}">${icon(TYPE_ICON[t.type] || 'wallet', 18)}</span>
      <span class="txn-main">
        <span class="txn-cat">${esc(t.category || '—')}${t.recurringId || t.recurring ? `<span class="tag" title="תנועה קבועה">${icon('repeat', 12)}</span>` : ''}</span>
        <span class="txn-sub">${esc(fmtDate(t.date))}${t.description ? ' · ' + esc(t.description) : ''}</span>
      </span>
      <span class="txn-amt ${amountClass(t.type)}">${money(t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : t.amount)}</span>
    </button>`;
}

/* ---------------- page ---------------- */
export default {
  title: 'כסף',
  render(sub) {
    const tab = ['reports', 'recurring'].includes(sub) ? sub : 'list';
    const tabs = `
      <div class="segmented" role="tablist">
        ${[['list', 'תנועות'], ['reports', 'דוחות'], ['recurring', 'קבועות']].map(([k, l]) =>
          `<a role="tab" href="#/money${k === 'list' ? '' : '/' + k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${l}</a>`).join('')}
      </div>`;
    return tabs + (tab === 'reports' ? reportsHTML() : tab === 'recurring' ? recurringHTML() : listHTML());
  },
};

/* ---------------- list ---------------- */
function filtered() {
  let data = [...store.state.transactions];
  const q = filter.q.trim();
  if (q) data = data.filter(t => `${t.description || ''} ${t.category || ''} ${t.amount}`.includes(q));
  if (filter.type) data = data.filter(t => t.type === filter.type);
  if (filter.category) data = data.filter(t => t.category === filter.category);
  if (filter.month) data = data.filter(t => (t.date || '').startsWith(filter.month));
  return data.sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function listHTML() {
  const all = store.state.transactions;
  if (!all.length) {
    return `<div class="card">${emptyState('wallet', 'עוד אין תנועות. הוסף הכנסה, הוצאה או כסף חיצוני (למשל עזרה מההורים).',
      `<button class="btn primary" data-click="newTxn">${icon('plus', 18)} תנועה ראשונה</button>`)}</div>`;
  }
  const cats = [...new Set(all.filter(t => !filter.type || t.type === filter.type).map(t => t.category).filter(Boolean))].sort();
  const months = [...new Set(all.map(t => (t.date || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  return `
    <div class="toolbar">
      <div class="search">${icon('search', 18)}<input type="search" placeholder="חיפוש" value="${esc(filter.q)}" data-input="txnSearch" aria-label="חיפוש"/></div>
      <div class="chips">
        ${[['', 'הכל'], ...TYPES.map(t => [t, TYPE_LABEL[t]])].map(([v, l]) => `<button class="chip ${filter.type === v ? 'on' : ''}" data-click="txnType" data-v="${v}">${l}</button>`).join('')}
      </div>
      <div class="filters">
        <select data-change="txnCat" aria-label="קטגוריה"><option value="">כל הקטגוריות</option>${options(cats, filter.category)}</select>
        <select data-change="txnMonth" aria-label="חודש"><option value="">כל החודשים</option>${options(months.map(m => [m, fmtMonthYear(m + '-01')]), filter.month)}</select>
      </div>
    </div>
    <div id="txn-list">${listBody()}</div>`;
}

function listBody() {
  const data = filtered();
  if (!data.length) return `<div class="card">${emptyState('search', 'לא נמצאו תנועות לסינון הזה', `<button class="btn ghost" data-click="txnClear">נקה סינון</button>`)}</div>`;
  const groups = new Map();
  data.forEach(t => { const k = (t.date || '').slice(0, 7) || '—'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const ext = store.state.settings.externalAsIncome;
  const entries = [...groups.entries()];
  const more = entries.length > monthsShown ? `<button class="btn ghost block" data-click="txnMore">הצג חודשים קודמים (${entries.length - monthsShown})</button>` : '';
  return entries.slice(0, monthsShown).map(([m, items]) => {
    const net = sum(items.filter(t => t.type === 'income' || (ext && t.type === 'external'))) - sum(items.filter(t => t.type === 'expense'));
    return `
      <section class="month-group">
        <header><h3>${m === '—' ? 'ללא תאריך' : esc(fmtMonthYear(m + '-01'))}</h3><span class="${net >= 0 ? 'pos' : 'neg'}">${money(net, { sign: true })}</span></header>
        <div class="card list">${items.map(txnRow).join('')}</div>
      </section>`;
  }).join('') + more;
}

function rerenderList() { const el = document.getElementById('txn-list'); if (el) el.innerHTML = listBody(); }

Object.assign(actions, {
  txnSearch: (el) => { filter.q = el.value; rerenderList(); },
  txnMore: () => { monthsShown += 6; rerenderList(); },
  txnType: (el) => { filter.type = el.dataset.v; filter.category = ''; actions._rerender(); },
  txnCat: (el) => { filter.category = el.value; rerenderList(); },
  txnMonth: (el) => { filter.month = el.value; rerenderList(); },
  txnClear: () => { filter = { q: '', type: '', category: '', month: '' }; actions._rerender(); },
  newTxn: (el) => openTxnForm({ type: el?.dataset?.type || 'expense' }),
  editTxn: (el) => { const t = store.state.transactions.find(x => x.id === el.dataset.id); if (t) openTxnForm(t); },
});

/* ---------------- transaction form ---------------- */
export function openTxnForm(t = {}) {
  const isEdit = !!t.id;
  const type = t.type || 'expense';
  const body = `
    <form class="stack" data-submit="saveTxn" data-id="${esc(t.id || '')}">
      <div class="segmented type-switch">
        ${TYPES.map(k => `<label class="${k}"><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''} data-change="txnFormType"/><span>${TYPE_LABEL[k]}</span></label>`).join('')}
      </div>
      ${field('סכום', moneyInput('amount', t.amount, 'required class="big"'))}
      ${field('קטגוריה', `<select name="category" id="txn-cat">${catOptions(type, t.category)}</select>`)}
      ${field('תאריך', `<input type="date" name="date" value="${esc(t.date || todayISO())}" required/>`)}
      ${field('הערה', `<input type="text" name="description" value="${esc(t.description || '')}" placeholder="לא חובה" maxlength="200"/>`)}
      ${!isEdit ? `<label class="check"><input type="checkbox" name="recurring"/><span>${icon('repeat', 16)} חוזרת כל חודש <small>(תירשם אוטומטית בכל חודש באותו יום)</small></span></label>` : ''}
      ${t.recurringId ? `<p class="note">${icon('repeat', 14)} נוצרה אוטומטית מתנועה קבועה. שינוי כאן משפיע רק על החודש הזה. <a href="#/money/recurring">ניהול קבועות</a></p>` : ''}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only" data-click="dupTxn" data-id="${esc(t.id)}" title="שכפול" aria-label="שכפול">${icon('copy', 18)}</button>
                    <button type="button" class="btn ghost icon-only danger-text" data-click="delTxn" data-id="${esc(t.id)}" title="מחיקה" aria-label="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">${isEdit ? 'שמירה' : 'הוספה'}</button>
      </div>
    </form>`;
  openModal(isEdit ? 'עריכת תנועה' : 'תנועה חדשה', body);
}

function catOptions(type, selected) {
  const list = store.cats(type);
  if (selected && !list.includes(selected)) list.push(selected);
  return options(list, selected) + `<option value="__new">+ קטגוריה חדשה…</option>`;
}

Object.assign(actions, {
  txnFormType: (el) => { document.getElementById('txn-cat').innerHTML = catOptions(el.value, ''); },
  async saveTxn(form) {
    const f = readForm(form);
    if (!f.amount || f.amount <= 0) return toast('נא להזין סכום');
    if (!f.date) return toast('נא לבחור תאריך');
    if (f.category === '__new') {
      const name = (prompt('שם הקטגוריה החדשה') || '').trim();
      if (!name) return;
      f.category = name;
      const cc = structuredClone(store.state.settings.customCats || {});
      (cc[f.type] ||= []).includes(name) || cc[f.type].push(name);
      store.saveSettings({ customCats: cc });
    }
    const id = form.dataset.id;
    const data = { date: f.date, type: f.type, category: f.category, amount: f.amount, description: f.description || '' };
    closeModal();
    if (id) { await store.update('transactions', id, data); toast('נשמר'); return; }
    if (f.recurring) {
      await store.add('recurring', { ...data, day: Number(f.date.slice(8, 10)), startMonth: f.date.slice(0, 7), active: true, skipped: [] });
      const n = await runRecurring(true);
      toast(n ? 'נוספה תנועה קבועה — תירשם בכל חודש' : 'נוספה תנועה קבועה — תירשם כשיגיע מועדה');
      return;
    }
    await store.add('transactions', data);
    toast('נוסף');
  },
  dupTxn(el) {
    const t = store.state.transactions.find(x => x.id === el.dataset.id);
    if (!t) return;
    const { id, recurringId, recurring, createdAt, updatedAt, ...rest } = t;
    openTxnForm({ ...rest, date: todayISO() });
  },
  async delTxn(el) {
    const t = store.state.transactions.find(x => x.id === el.dataset.id);
    if (!t) return;
    closeModal();
    await store.remove('transactions', t.id);
    // a generated occurrence must not come back next time the generator runs
    const rule = t.recurringId && store.state.recurring.find(r => r.id === t.recurringId);
    if (rule) await store.update('recurring', rule.id, { skipped: [...new Set([...(rule.skipped || []), t.date.slice(0, 7)])] });
    const { id, createdAt, updatedAt, ...data } = t;
    toast('התנועה נמחקה', {
      undo: async () => {
        await store.set('transactions', id, data);
        if (rule) await store.update('recurring', rule.id, { skipped: (rule.skipped || []).filter(m => m !== t.date.slice(0, 7)) });
      },
    });
  },
});

/* ---------------- reports ---------------- */
function reportsHTML() {
  const tx = store.state.transactions;
  if (!tx.length) return `<div class="card">${emptyState('chart', 'הדוחות יופיעו אחרי שיהיו תנועות')}</div>`;
  const ext = store.state.settings.externalAsIncome;
  const years = [...new Set(tx.map(t => (t.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  if (!years.includes(reportYear)) reportYear = years[0];
  const yTx = tx.filter(t => (t.date || '').startsWith(reportYear));
  const inc = sum(yTx.filter(t => t.type === 'income')), exp = sum(yTx.filter(t => t.type === 'expense')), xt = sum(yTx.filter(t => t.type === 'external'));
  const net = inc + (ext ? xt : 0) - exp;
  const months = Array.from({ length: 12 }, (_, i) => {
    const k = `${reportYear}-${String(i + 1).padStart(2, '0')}`;
    const mt = yTx.filter(t => t.date.startsWith(k));
    return { label: monthName(i, 'short').replace('׳', ''), values: [sum(mt.filter(t => t.type === 'income')), sum(mt.filter(t => t.type === 'expense'))] };
  });
  const activeMonths = months.filter(m => m.values[0] || m.values[1]).length || 1;
  const cat = {};
  yTx.filter(t => t.type === 'expense').forEach(t => { cat[t.category || 'אחר'] = (cat[t.category || 'אחר'] || 0) + Number(t.amount || 0); });
  const catRows = Object.entries(cat).sort((a, b) => b[1] - a[1]);
  const maxCat = catRows.length ? catRows[0][1] : 1;
  const allInc = sum(tx.filter(t => t.type === 'income')), allExp = sum(tx.filter(t => t.type === 'expense')), allExt = sum(tx.filter(t => t.type === 'external'));

  return `
    <div class="section-head">
      <h2>שנת ${esc(reportYear)}</h2>
      <select data-change="reportYear" aria-label="שנה">${options(years, reportYear)}</select>
    </div>
    <div class="stats-4">
      <div class="stat"><span>הכנסות</span><b class="pos">${money(inc)}</b></div>
      <div class="stat"><span>הוצאות</span><b class="neg">${money(exp)}</b></div>
      <div class="stat"><span>חיצוני</span><b class="ext">${money(xt)}</b></div>
      <div class="stat"><span>נטו${ext ? ' (כולל חיצוני)' : ''}</span><b class="${net >= 0 ? 'pos' : 'neg'}">${money(net)}</b></div>
    </div>
    <div class="card">
      <div class="card-head"><h3>חודש אחר חודש</h3><span class="muted small">ממוצע הוצאה חודשית ${money(exp / activeMonths)}</span></div>
      ${barChart(months, { colors: ['var(--pos)', 'var(--neg)'], names: ['הכנסות', 'הוצאות'] })}
    </div>
    ${catRows.length ? `
    <div class="card">
      <div class="card-head"><h3>לאן הלך הכסף</h3><span class="muted small">הוצאות ${esc(reportYear)}</span></div>
      <div class="bars">
        ${catRows.map(([c, v]) => `
          <div class="hbar"><span class="hbar-l">${esc(c)}</span><span class="hbar-track"><i style="width:${(v / maxCat) * 100}%"></i></span><span class="hbar-v">${money(v)}</span></div>`).join('')}
      </div>
    </div>` : ''}
    <div class="card">
      <div class="card-head"><h3>מתחילת הדרך</h3></div>
      <dl class="kv">
        <div><dt>סך הכנסות</dt><dd class="pos">${money(allInc)}</dd></div>
        <div><dt>סך הוצאות</dt><dd class="neg">${money(allExp)}</dd></div>
        <div><dt>כספים חיצוניים</dt><dd class="ext">${money(allExt)}</dd></div>
        <div><dt>משכנתא ששולמה (לפי התנועות)</dt><dd>${money(store.derived().mortgagePaid)}</dd></div>
      </dl>
    </div>
    <div class="row-actions end"><button class="btn ghost" data-click="exportCSV">${icon('download', 18)} ייצוא לאקסל (CSV)</button></div>`;
}
actions.reportYear = (el) => { reportYear = el.value; actions._rerender(); };

/* ---------------- recurring ---------------- */
function nextOccurrence(r) {
  const cur = thisMonth();
  let m = r.startMonth > cur ? r.startMonth : cur;
  for (let i = 0; i < 3; i++, m = nextYm(m)) {
    const d = dateFor(m, r.day);
    if (d >= todayISO() && !(r.skipped || []).includes(m) && (!r.endMonth || m <= r.endMonth)) return d;
  }
  return null;
}

function recurringHTML() {
  const rules = [...store.state.recurring].sort((a, b) => (b.active !== false) - (a.active !== false) || Number(b.amount) - Number(a.amount));
  const monthlyOut = sum(rules.filter(r => r.active !== false && r.type === 'expense'));
  const monthlyIn = sum(rules.filter(r => r.active !== false && r.type === 'income'));
  return `
    <div class="card info">
      ${icon('info', 18)}
      <p>תנועה קבועה נרשמת <b>אוטומטית</b> בכל חודש ביום שבחרת — בלי ללחוץ על כלום. אם פספסת חודשים, הם יושלמו בכניסה הבאה. מחיקת תנועה שנוצרה מדלגת על אותו חודש בלבד.</p>
    </div>
    ${rules.length ? `
    <div class="stats-2">
      <div class="stat"><span>הוצאות קבועות בחודש</span><b class="neg">${money(monthlyOut)}</b></div>
      <div class="stat"><span>הכנסות קבועות בחודש</span><b class="pos">${money(monthlyIn)}</b></div>
    </div>
    <div class="card list">
      ${rules.map(r => {
        const next = r.active !== false ? nextOccurrence(r) : null;
        return `
        <button class="txn ${r.active === false ? 'paused' : ''}" data-click="editRule" data-id="${esc(r.id)}">
          <span class="txn-ic ${amountClass(r.type)}">${icon(r.active === false ? 'pause' : 'repeat', 18)}</span>
          <span class="txn-main">
            <span class="txn-cat">${esc(r.category)}${r.description ? ` <span class="muted">· ${esc(r.description)}</span>` : ''}</span>
            <span class="txn-sub">${r.active === false ? 'מושהה' : `כל ${esc(r.day)} בחודש${next ? ' · הבא: ' + esc(fmtDate(next)) : ''}`}${r.endMonth ? ` · עד ${esc(fmtMonthYear(r.endMonth + '-01'))}` : ''}</span>
          </span>
          <span class="txn-amt ${amountClass(r.type)}">${money(r.amount)}</span>
        </button>`;
      }).join('')}
    </div>` : `<div class="card">${emptyState('repeat', 'אין תנועות קבועות. למשל: חיוב משכנתא, ארנונה, ועד בית, משכורת.')}</div>`}
    <div class="row-actions end"><button class="btn primary" data-click="newRule">${icon('plus', 18)} תנועה קבועה</button></div>`;
}

function openRuleForm(r = {}) {
  const isEdit = !!r.id;
  const type = r.type || 'expense';
  openModal(isEdit ? 'עריכת תנועה קבועה' : 'תנועה קבועה חדשה', `
    <form class="stack" data-submit="saveRule" data-id="${esc(r.id || '')}">
      <div class="segmented type-switch">
        ${TYPES.map(k => `<label class="${k}"><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''} data-change="txnFormType"/><span>${TYPE_LABEL[k]}</span></label>`).join('')}
      </div>
      ${field('סכום חודשי', moneyInput('amount', r.amount, 'required class="big"'))}
      ${field('קטגוריה', `<select name="category" id="txn-cat">${catOptions(type, r.category || (type === 'expense' ? 'משכנתא' : ''))}</select>`)}
      <div class="grid-2">
        ${field('יום בחודש', `<input type="number" name="day" min="1" max="31" value="${esc(r.day || new Date().getDate())}" required/>`)}
        ${field('החל מחודש', `<input type="month" name="startMonth" value="${esc(r.startMonth || thisMonth())}" required/>`)}
      </div>
      ${field('עד חודש', `<input type="month" name="endMonth" value="${esc(r.endMonth || '')}"/>`, 'ריק = ללא הגבלה')}
      ${field('הערה', `<input type="text" name="description" value="${esc(r.description || '')}" placeholder="לא חובה" maxlength="200"/>`)}
      ${isEdit ? `<label class="check"><input type="checkbox" name="active" ${r.active !== false ? 'checked' : ''}/><span>פעילה</span></label>
                  <p class="note">שינוי הסכום משפיע מעכשיו והלאה. תנועות שכבר נרשמו לא משתנות.</p>` : ''}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only danger-text" data-click="delRule" data-id="${esc(r.id)}" aria-label="מחיקה" title="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">${isEdit ? 'שמירה' : 'הוספה'}</button>
      </div>
    </form>`);
}

Object.assign(actions, {
  newRule: () => openRuleForm(),
  editRule: (el) => { const r = store.state.recurring.find(x => x.id === el.dataset.id); if (r) openRuleForm(r); },
  async saveRule(form) {
    const f = readForm(form);
    if (!f.amount || f.amount <= 0) return toast('נא להזין סכום');
    if (f.category === '__new') { const n = (prompt('שם הקטגוריה החדשה') || '').trim(); if (!n) return; f.category = n; }
    const id = form.dataset.id;
    const data = {
      type: f.type, category: f.category, amount: f.amount, description: f.description || '',
      day: Math.min(31, Math.max(1, Number(f.day) || 1)), startMonth: f.startMonth, endMonth: f.endMonth || null,
    };
    closeModal();
    if (id) {
      // months already recorded keep their own transaction; changes apply to months not yet recorded
      await store.update('recurring', id, { ...data, active: !!f.active });
    } else {
      await store.add('recurring', { ...data, active: true, skipped: [] });
    }
    const n = await runRecurring(true);
    toast(n ? `נשמר · נרשמו ${n} תנועות` : 'נשמר');
  },
  async delRule(el) {
    const ok = await confirmDialog('התנועה הקבועה תימחק ולא תירשם יותר. תנועות שכבר נרשמו יישארו.', { title: 'מחיקת תנועה קבועה', confirmText: 'מחיקה', danger: true });
    if (!ok) return;
    closeModal();
    await store.remove('recurring', el.dataset.id);
    toast('נמחק');
  },
  exportCSV() {
    const esc2 = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const rows = [['תאריך', 'סוג', 'קטגוריה', 'סכום', 'הערה', 'קבועה']]
      .concat([...store.state.transactions].sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .map(t => [t.date, TYPE_LABEL[t.type] || t.type, t.category, t.amount, t.description, t.recurringId || t.recurring ? 'כן' : '']));
    download('﻿' + rows.map(r => r.map(esc2).join(',')).join('\n'), `transactions_${todayISO()}.csv`, 'text/csv;charset=utf-8');
  },
});

export function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
