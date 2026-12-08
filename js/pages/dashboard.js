/* ============================================================
   Home — the control center
   ============================================================ */
import { store } from '../store.js';
import { actions } from '../actions.js';
import { esc, money, pct, icon, fmtDate, fmtMonthYear, thisMonth, timeAgo, daysSince, durationHe, todayISO, toDate, countUp } from '../ui.js';
import { ring, sparkline } from '../charts.js';
import { txnRow, openTxnForm, nextOccurrence, catIcon } from './money.js';
import { balanceProjection } from '../mortgage.js';

const sum = (a) => a.reduce((s, t) => s + (Number(t.amount) || 0), 0);

export default {
  title: 'ראשי',
  render() {
    const s = store.state;
    const d = store.derived();
    const hasProperty = !!(d.property && (d.value || d.purchasePrice));
    const hasMortgage = !!d.mortgage;
    const hasTx = s.transactions.length > 0;

    /* ---------- onboarding (only until the basics exist) ---------- */
    const steps = [
      { done: hasProperty, label: 'פרטי הנכס', sub: 'מחיר רכישה ושווי נוכחי', page: 'property' },
      { done: hasMortgage, label: 'המשכנתא', sub: 'מסלולים או יתרה מהבנק', page: 'mortgage' },
      { done: hasTx, label: 'תנועה ראשונה', sub: 'הכנסה, הוצאה או חיצוני', act: 'newTxn' },
    ];
    const onboarding = steps.every(x => x.done) ? '' : `
      <div class="card onboarding">
        <div class="card-head"><h3>${icon('sparkle', 18)} בוא נתחיל</h3><span class="muted small">${steps.filter(x => x.done).length}/3</span></div>
        ${steps.map(x => `
          <button class="step ${x.done ? 'done' : ''}" ${x.act ? `data-click="${x.act}"` : `data-click="go" data-page="${x.page}"`}>
            <span class="step-dot">${x.done ? icon('check', 14) : ''}</span>
            <span><b>${x.label}</b><small>${x.sub}</small></span>
            ${icon('chevron', 18, 'muted')}
          </button>`).join('')}
      </div>`;

    /* ---------- hero ---------- */
    const m = d.mortgage;
    const approx = m && m.approx;
    const hero = `
      <section class="hero">
        <div class="hero-main">
          <span class="hero-lbl">${d.equity != null ? 'ההון שלך בנכס' : 'שווי הנכס'}${approx && d.equity != null ? ' <span class="badge">הערכה</span>' : ''}</span>
          <span class="hero-val">${countUp(money(d.equity != null ? d.equity : d.value, { approx: approx && d.equity != null }))}</span>
          ${d.equity != null && d.value ? `<span class="hero-sub">${pct((d.equity / d.value) * 100, 0)} מהנכס בבעלותך</span>` : ''}
        </div>
        ${d.loan ? ring(d.loan.paidPct, { label: 'נפרע', color: '#fff' }) : ''}
        <div class="hero-row n${d.loan ? 3 : 2}">
          <div><span>שווי הנכס</span><b>${money(d.value)}</b></div>
          <div><span>יתרת משכנתא</span><b>${m ? money(m.balance, { approx }) : '—'}</b></div>
          ${d.loan ? `<div><span>החזר חודשי</span><b>${money(d.loan.monthlyPayment, { approx: true })}</b></div>` : ''}
        </div>
      </section>`;

    /* ---------- this month ---------- */
    const cur = thisMonth();
    const mt = s.transactions.filter(t => (t.date || '').startsWith(cur));
    const ext = s.settings.externalAsIncome;
    const inc = sum(mt.filter(t => t.type === 'income')), exp = sum(mt.filter(t => t.type === 'expense')), xt = sum(mt.filter(t => t.type === 'external'));
    const net = inc + (ext ? xt : 0) - exp;
    const month = `
      <div class="card">
        <div class="card-head"><h3>${esc(fmtMonthYear(cur + '-01'))}</h3><a class="link small" href="#/money">כל התנועות</a></div>
        <div class="stats-3 flat">
          <div class="stat"><span>הכנסות</span><b class="pos">${countUp(money(inc))}</b></div>
          <div class="stat"><span>הוצאות</span><b class="neg">${countUp(money(exp))}</b></div>
          <div class="stat"><span>נטו</span><b class="${net >= 0 ? 'pos' : 'neg'}">${countUp(money(net))}</b></div>
        </div>
        ${xt ? `<p class="muted small">+ ${money(xt)} כספים חיצוניים החודש</p>` : ''}
        <div class="quick">
          <button class="qbtn income" data-click="newTxn" data-type="income">${icon('plus', 16)} הכנסה</button>
          <button class="qbtn expense" data-click="newTxn" data-type="expense">${icon('plus', 16)} הוצאה</button>
          <button class="qbtn external" data-click="newTxn" data-type="external">${icon('plus', 16)} חיצוני</button>
        </div>
      </div>`;

    /* ---------- coming up (recurring, next 14 days) ---------- */
    const today = todayISO();
    const soon = s.recurring.filter(r => r.active !== false)
      .map(r => ({ r, date: nextOccurrence(r) }))
      .filter(x => x.date && (toDate(x.date) - toDate(today)) / 86400000 <= 14)
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
    const inDays = (iso) => { const n = Math.round((toDate(iso) - toDate(today)) / 86400000); return n <= 0 ? 'היום' : n === 1 ? 'מחר' : `בעוד ${n} ימים`; };
    const upcoming = soon.length ? `
      <div class="card">
        <div class="card-head"><h3>${icon('clock', 18)} בקרוב</h3><a class="link small" href="#/money/recurring">קבועות</a></div>
        <div class="list compact">
          ${soon.map(({ r, date }) => `
            <div class="txn static">
              ${catIcon(r.category, r.type)}
              <span class="txn-main"><span class="txn-cat">${esc(r.category)}</span><span class="txn-sub">${esc(fmtDate(date))}</span></span>
              <span class="soon-when ${inDays(date) === 'היום' || inDays(date) === 'מחר' ? 'hot' : ''}">${esc(inDays(date))}</span>
              <span class="txn-amt ${r.type === 'income' ? 'pos' : r.type === 'external' ? 'ext' : 'neg'}">${money(r.type === 'expense' ? -r.amount : r.amount)}</span>
            </div>`).join('')}
        </div>
      </div>` : '';

    /* ---------- mortgage summary ---------- */
    let spark = '';
    if (d.loan) {
      const proj = balanceProjection(d.tracks, today, { inflation: s.settings.inflation });
      spark = sparkline(proj.map(p => ({ x: p.date, y: p.balance })));
    } else if (d.manualHist.length > 1) {
      spark = sparkline(d.manualHist.map(h => ({ x: toDate(h.date), y: Number(h.remainingBalance) })));
    }
    const mortgageCard = d.loan ? `
      <div class="card">
        <div class="card-head"><h3>${icon('bank', 18)} משכנתא</h3><a class="link small" href="#/mortgage">פירוט</a></div>
        ${spark ? `<div class="spark-box"><div class="spark-lbl"><span class="muted small">יתרה היום</span><b>${money(d.mortgage.balance, { approx: true })}</b></div>${spark}<div class="spark-axis"><span>היום</span><span>${esc(fmtMonthYear(d.loan.endDate))}</span></div></div>` : ''}
        <dl class="kv">
          <div><dt>מסלולים</dt><dd>${d.loan.tracks.length}</dd></div>
          <div><dt>נותרו</dt><dd>${esc(durationHe(d.loan.monthsLeft))}</dd></div>
          <div><dt>סיום משוער</dt><dd>${esc(fmtMonthYear(d.loan.endDate))}</dd></div>
          <div><dt>ריבית שעוד תשולם</dt><dd class="neg">${money(d.loan.futureInterest, { approx: true })}</dd></div>
        </dl>
      </div>` : '';

    /* ---------- investment ---------- */
    const invest = d.paperGain != null ? `
      <div class="card">
        <div class="card-head"><h3>${icon('trend', 18)} הנכס כהשקעה</h3><a class="link small" href="#/property">פירוט</a></div>
        <dl class="kv">
          <div><dt>עלות כוללת</dt><dd>${money(d.costBasis)}</dd></div>
          <div><dt>שווי היום</dt><dd>${money(d.value)}</dd></div>
          <div><dt>עליית ערך</dt><dd class="${d.paperGain >= 0 ? 'pos' : 'neg'}">${money(d.paperGain, { sign: true })} <small>(${pct((d.paperGain / d.costBasis) * 100)})</small></dd></div>
        </dl>
      </div>` : '';

    /* ---------- needs attention ---------- */
    const nudges = [];
    if (hasProperty && daysSince(d.valueUpdated) > 180) nudges.push({ ic: 'building', t: 'לעדכן את שווי הנכס', s: d.valueUpdated ? 'עודכן ' + timeAgo(d.valueUpdated) : 'עוד לא הוזן', page: 'property' });
    if (m && m.source === 'manual' && daysSince(m.updated) > 120) nudges.push({ ic: 'bank', t: 'לעדכן יתרת משכנתא', s: 'עודכן ' + timeAgo(m.updated), page: 'mortgage' });
    // the bank-report update is optional: remind only users who already use it
    if (m && m.source === 'tracks' && d.tracks.some(t => (t.anchors || []).some(a => !a.auto)) && daysSince(m.updated) > 400) nudges.push({ ic: 'file', t: 'לעדכן יתרות לפי הדוח השנתי', s: 'עודכן ' + timeAgo(m.updated), page: 'mortgage' });
    const attention = nudges.length ? `
      <div class="card">
        <div class="card-head"><h3>${icon('alert', 18)} כדאי לעדכן</h3></div>
        ${nudges.map(n => `<button class="step" data-click="go" data-page="${n.page}"><span class="nudge-ic">${icon(n.ic, 18)}</span><span><b>${esc(n.t)}</b><small>${esc(n.s)}</small></span>${icon('chevron', 18, 'muted')}</button>`).join('')}
      </div>` : '';

    /* ---------- recent ---------- */
    const recent = [...s.transactions].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
    const recentCard = recent.length ? `
      <div class="card">
        <div class="card-head"><h3>תנועות אחרונות</h3><a class="link small" href="#/money">הכל</a></div>
        <div class="list">${recent.map(txnRow).join('')}</div>
      </div>` : '';

    return `
      ${onboarding}
      ${hero}
      <div class="dash-grid">
        <div class="col">${month}${upcoming}${attention}${recentCard}</div>
        <div class="col">${mortgageCard}${invest}</div>
      </div>`;
  },
};

// make the quick-add buttons available here too (registered once)
actions.newTxn ||= (el) => openTxnForm({ type: el?.dataset?.type || 'expense' });
