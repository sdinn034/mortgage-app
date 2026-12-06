/* ============================================================
   Property — details, value history, purchase costs, investment view
   ============================================================ */
import { store } from '../store.js';
import { actions } from '../actions.js';
import {
  esc, money, pct, icon, fmtDate, todayISO, openModal, closeModal, toast, confirmDialog,
  readForm, options, field, moneyInput, emptyState, timeAgo, toDate,
} from '../ui.js';
import { lineChart } from '../charts.js';

export default {
  title: 'נכס',
  render() {
    const d = store.derived();
    const p = d.property;
    if (!p) {
      return `<div class="card">${emptyState('building', 'עוד לא הוזנו פרטי הנכס', `<button class="btn primary" data-click="editProperty">${icon('plus', 18)} הוספת פרטי הנכס</button>`)}</div>`;
    }

    /* details */
    const details = `
      <section class="card">
        <div class="card-head"><h3>${esc(p.name || 'הנכס')}</h3><button class="btn ghost sm" data-click="editProperty">${icon('edit', 16)} עריכה</button></div>
        <dl class="kv cols">
          <div><dt>מחיר רכישה</dt><dd>${p.purchasePrice ? money(p.purchasePrice) : '<button class="link" data-click="editProperty">הוסף</button>'}</dd></div>
          <div><dt>תאריך רכישה</dt><dd>${p.purchaseDate ? esc(fmtDate(p.purchaseDate)) : '—'}</dd></div>
          <div><dt>הון עצמי בקנייה</dt><dd>${p.ownCapital ? money(p.ownCapital) : '—'}</dd></div>
          <div><dt>שווי נוכחי</dt><dd><b>${money(d.value)}</b></dd></div>
        </dl>
        ${p.notes ? `<p class="small muted">${esc(p.notes)}</p>` : ''}
      </section>`;

    /* value */
    const hist = d.valueHistory;
    const pts = hist.map(h => ({ x: toDate(h.date), y: Number(h.value) }));
    if (p.purchasePrice && p.purchaseDate && !hist.some(h => h.date === p.purchaseDate)) pts.unshift({ x: toDate(p.purchaseDate), y: Number(p.purchasePrice) });
    const chart = pts.length > 1 ? lineChart([{ points: pts.sort((a, b) => a.x - b.x), color: 'var(--accent)', area: true, dots: true }]) : '';
    const change = p.purchasePrice && d.value ? d.value - p.purchasePrice : null;
    const value = `
      <div class="section-head"><h2>שווי הנכס</h2><button class="btn primary sm" data-click="newValue">${icon('plus', 16)} עדכון שווי</button></div>
      <div class="card">
        <div class="value-head">
          <div><div class="big-num">${money(d.value)}</div><span class="muted small">${d.valueUpdated ? 'עודכן ' + esc(timeAgo(d.valueUpdated)) : 'לא עודכן'}</span></div>
          ${change != null ? `<div class="delta ${change >= 0 ? 'pos' : 'neg'}">${icon(change >= 0 ? 'trend' : 'arrowDown', 16)} ${money(change, { sign: true })}<small>${pct((change / p.purchasePrice) * 100)} מאז הרכישה</small></div>` : ''}
        </div>
        ${chart}
        ${hist.length ? `<div class="list compact">${[...hist].reverse().map(h => `
          <button class="txn" data-click="editValue" data-id="${esc(h.id)}">
            <span class="txn-main"><span class="txn-cat">${esc(fmtDate(h.date))}</span>${h.note ? `<span class="txn-sub">${esc(h.note)}</span>` : ''}</span>
            <span class="txn-amt">${money(h.value)}</span>
          </button>`).join('')}</div>` : `<p class="muted small">אפשר לעדכן לפי הערכת שמאי, עסקאות דומות באזור או הערכה שלך.</p>`}
      </div>`;

    /* purchase costs */
    const costs = [...store.state.purchaseExpenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const costsHTML = `
      <div class="section-head"><h2>עלויות רכישה</h2><button class="btn ghost sm" data-click="newCost">${icon('plus', 16)} הוספה</button></div>
      <div class="card">
        ${costs.length ? `
          <div class="list compact">${costs.map(c => `
            <button class="txn" data-click="editCost" data-id="${esc(c.id)}">
              <span class="txn-ic">${icon('receipt', 18)}</span>
              <span class="txn-main"><span class="txn-cat">${esc(c.category || '—')}</span><span class="txn-sub">${esc(fmtDate(c.date))}${c.description ? ' · ' + esc(c.description) : ''}</span></span>
              <span class="txn-amt neg">${money(c.amount)}</span>
            </button>`).join('')}</div>
          <div class="total-row"><span>סה״כ</span><b>${money(d.purchaseCosts)}</b></div>`
        : `<p class="muted small">עורך דין, תיווך, מס רכישה, שמאי, שיפוץ ראשוני…</p>`}
      </div>`;

    /* investment */
    const invest = d.costBasis ? `
      <div class="section-head"><h2>הנכס כהשקעה</h2></div>
      <div class="card">
        <dl class="kv">
          <div><dt>מחיר רכישה</dt><dd>${money(d.purchasePrice)}</dd></div>
          <div><dt>+ עלויות רכישה</dt><dd>${money(d.purchaseCosts)}</dd></div>
          <div><dt>+ שיפוצים (תנועות בקטגוריית "שיפוץ")</dt><dd>${money(d.improvements)}</dd></div>
          <div class="sep"><dt><b>עלות כוללת</b></dt><dd><b>${money(d.costBasis)}</b></dd></div>
          <div><dt>שווי היום</dt><dd>${money(d.value)}</dd></div>
          <div class="sep"><dt><b>עליית ערך</b></dt><dd class="${d.paperGain >= 0 ? 'pos' : 'neg'}"><b>${money(d.paperGain, { sign: true })}</b> <small>(${pct((d.paperGain / d.costBasis) * 100)})</small></dd></div>
        </dl>
        <p class="note">הוצאות שוטפות (ארנונה, חשמל, ועד בית) הן הוצאות מחיה ולא נכנסות לעלות הנכס.</p>
      </div>` : `<div class="card info">${icon('info', 18)}<p>הזן מחיר רכישה כדי לראות כמה הנכס עלה לך בפועל ואת עליית הערך.</p></div>`;

    return details + value + costsHTML + invest;
  },
};

/* ---------------- forms ---------------- */
function openPropertyForm() {
  const p = store.derived().property || {};
  const isNew = !p.id;
  openModal(isNew ? 'פרטי הנכס' : 'עריכת פרטי הנכס', `
    <form class="stack" data-submit="saveProperty">
      ${field('שם', `<input type="text" name="name" value="${esc(p.name || '')}" placeholder="למשל: הדירה ברחובות" maxlength="60"/>`)}
      <div class="grid-2">
        ${field('מחיר רכישה', moneyInput('purchasePrice', p.purchasePrice))}
        ${field('תאריך רכישה', `<input type="date" name="purchaseDate" value="${esc(p.purchaseDate || '')}"/>`)}
      </div>
      ${field('הון עצמי ששמת בקנייה', moneyInput('ownCapital', p.ownCapital), 'לא חובה')}
      ${isNew ? field('שווי נוכחי (הערכה)', moneyInput('currentValue', p.currentValue), 'אפשר להשאיר ריק ולעדכן אחר כך') : ''}
      ${field('הערות', `<textarea name="notes" rows="2" maxlength="500">${esc(p.notes || '')}</textarea>`)}
      <button type="submit" class="btn primary block">שמירה</button>
    </form>`);
}

function openValueForm(h = {}) {
  const isEdit = !!h.id;
  openModal(isEdit ? 'עריכת שווי' : 'עדכון שווי', `
    <form class="stack" data-submit="saveValue" data-id="${esc(h.id || '')}">
      ${field('שווי', moneyInput('value', h.value, 'required class="big"'))}
      ${field('נכון לתאריך', `<input type="date" name="date" value="${esc(h.date || todayISO())}" required/>`)}
      ${field('מקור / הערה', `<input type="text" name="note" value="${esc(h.note || '')}" placeholder="שמאי, עסקה בבניין, הערכה…" maxlength="120"/>`)}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only danger-text" data-click="delValue" data-id="${esc(h.id)}" aria-label="מחיקה" title="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">שמירה</button>
      </div>
    </form>`);
}

function openCostForm(c = {}) {
  const isEdit = !!c.id;
  const cats = store.cats('purchase');
  if (c.category && !cats.includes(c.category)) cats.push(c.category);
  openModal(isEdit ? 'עריכת עלות רכישה' : 'עלות רכישה', `
    <form class="stack" data-submit="saveCost" data-id="${esc(c.id || '')}">
      ${field('סכום', moneyInput('amount', c.amount, 'required class="big"'))}
      <div class="grid-2">
        ${field('קטגוריה', `<select name="category">${options(cats, c.category)}</select>`)}
        ${field('תאריך', `<input type="date" name="date" value="${esc(c.date || todayISO())}" required/>`)}
      </div>
      ${field('הערה', `<input type="text" name="description" value="${esc(c.description || '')}" placeholder="לא חובה" maxlength="200"/>`)}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only danger-text" data-click="delCost" data-id="${esc(c.id)}" aria-label="מחיקה" title="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">שמירה</button>
      </div>
    </form>`);
}

/* keep property.currentValue in sync with the newest value-history entry */
async function syncCurrentValue() {
  await new Promise(r => setTimeout(r, 60)); // let the live listener deliver the write first
  const d = store.derived();
  const latest = d.valueHistory[d.valueHistory.length - 1];
  if (d.property && latest && Number(d.property.currentValue) !== Number(latest.value)) {
    await store.update('properties', d.property.id, { currentValue: Number(latest.value) });
  }
}

Object.assign(actions, {
  editProperty: () => openPropertyForm(),
  async saveProperty(form) {
    const f = readForm(form);
    const p = store.derived().property;
    const data = { name: f.name || '', purchasePrice: f.purchasePrice || 0, purchaseDate: f.purchaseDate || '', ownCapital: f.ownCapital || 0, notes: f.notes || '' };
    closeModal();
    if (p) await store.update('properties', p.id, data);
    else {
      await store.add('properties', { ...data, currentValue: f.currentValue || f.purchasePrice || 0 });
      if (f.currentValue) await store.add('propertyValueHistory', { date: todayISO(), value: f.currentValue, note: 'הערכה ראשונה' });
    }
    toast('נשמר');
  },
  newValue: () => openValueForm(),
  editValue: (el) => { const h = store.state.propertyValueHistory.find(x => x.id === el.dataset.id); if (h) openValueForm(h); },
  async saveValue(form) {
    const f = readForm(form);
    if (!(f.value > 0) || !f.date) return toast('נא למלא שווי ותאריך');
    const data = { date: f.date, value: f.value, note: f.note || '' };
    closeModal();
    if (form.dataset.id) await store.update('propertyValueHistory', form.dataset.id, data);
    else await store.add('propertyValueHistory', data);
    await syncCurrentValue();
    toast('השווי עודכן');
  },
  async delValue(el) {
    const h = store.state.propertyValueHistory.find(x => x.id === el.dataset.id);
    closeModal();
    await store.remove('propertyValueHistory', h.id);
    await syncCurrentValue();
    const { id, createdAt, updatedAt, ...data } = h;
    toast('נמחק', { undo: async () => { await store.set('propertyValueHistory', id, data); await syncCurrentValue(); } });
  },
  newCost: () => openCostForm(),
  editCost: (el) => { const c = store.state.purchaseExpenses.find(x => x.id === el.dataset.id); if (c) openCostForm(c); },
  async saveCost(form) {
    const f = readForm(form);
    if (!(f.amount > 0) || !f.date) return toast('נא למלא סכום ותאריך');
    const data = { date: f.date, category: f.category, amount: f.amount, description: f.description || '' };
    closeModal();
    if (form.dataset.id) await store.update('purchaseExpenses', form.dataset.id, data);
    else await store.add('purchaseExpenses', data);
    toast('נשמר');
  },
  async delCost(el) {
    const c = store.state.purchaseExpenses.find(x => x.id === el.dataset.id);
    closeModal();
    await store.remove('purchaseExpenses', c.id);
    const { id, createdAt, updatedAt, ...data } = c;
    toast('נמחק', { undo: () => store.set('purchaseExpenses', id, data) });
  },
});
