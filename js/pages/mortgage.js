/* ============================================================
   Mortgage — two levels, user's choice:
   • simple: enter the total balance from the bank from time to time
   • tracks: enter each track once → automatic estimate every month
     (+ optional: correct it from the bank's balance report)
   ============================================================ */
import { store } from '../store.js';
import { actions } from '../actions.js';
import {
  esc, money, pct, icon, fmtDate, fmtMonthYear, todayISO, openModal, closeModal, toast, confirmDialog,
  readForm, options, field, moneyInput, emptyState, durationHe, timeAgo, toDate, countUp, haptic,
} from '../ui.js';
import { TRACK_KINDS, METHODS, trackStatus, balanceProjection, simulatePrepayment, isTrackValid } from '../mortgage.js';
import { lineChart } from '../charts.js';
import { pdfToPages, parseBankReport, matchTracks } from '../bankreport.js';

let simState = { trackId: '', amount: '' };
const KIND_COLOR = { prime: '#2563EB', fixed: '#16A34A', fixedLinked: '#D97706', variable: '#7C3AED', variableLinked: '#DB2777', other: '#64748B' };
const kindColor = (t) => KIND_COLOR[t.kind] || KIND_COLOR.other;

export default {
  title: 'משכנתא',
  render() {
    const d = store.derived();
    const tracks = store.state.mortgageTracks;
    if (!tracks.length && !d.manualHist.length) return emptyHTML();
    return tracks.length ? tracksHTML(d) : manualHTML(d);
  },
};

function emptyHTML() {
  return `
    <div class="card">
      ${emptyState('bank', 'איך תרצה לעקוב אחרי המשכנתא?')}
      <div class="choice">
        <button class="choice-btn" data-click="newTrack">
          ${icon('layers', 24)}<b>לפי מסלולים</b><small>מזינים פעם אחת את המסלולים מהבנק, והאפליקציה מחשבת כל חודש לבד: יתרה, החזר, תאריך סיום.</small><span class="badge">מומלץ</span>
        </button>
        <button class="choice-btn" data-click="newBalance">
          ${icon('edit', 24)}<b>רק יתרה כוללת</b><small>מעתיקים מדי פעם את היתרה מאפליקציית הבנק. בלי חישובים.</small>
        </button>
        ${pdfPickerBtn('choice-btn', `${icon('upload', 24)}<b>יש לי דוח יתרות מהבנק (PDF)</b><small>האפליקציה קוראת את הדוח ויוצרת את המסלולים לבד. הקובץ נקרא רק במכשיר שלך.</small>`)}
      </div>
    </div>`;
}

/* ---------------- tracks view ---------------- */
function tracksHTML(d) {
  const L = d.loan;
  const opts = { inflation: store.state.settings.inflation };
  const tracks = store.state.mortgageTracks;
  const anyLinked = L && L.tracks.some(t => t.linked);
  const proj = balanceProjection(tracks, todayISO(), opts);
  const hist = d.manualHist.map(h => ({ x: toDate(h.date), y: Number(h.remainingBalance) }));
  const chart = proj.length > 1 ? lineChart([
    { points: proj.map(p => ({ x: p.date, y: p.balance })), color: 'var(--accent)', area: true, label: 'תחזית' },
    ...(hist.length ? [{ points: hist, color: 'var(--c2)', dots: true, label: 'לפי דוחות / יתרות שהזנת' }] : []),
  ], { yMinZero: true, xFormat: (x) => String(x.getFullYear()), markers: [{ x: toDate(todayISO()), label: 'היום' }] }) : '';

  // how the balance splits between the tracks
  const valid = L ? L.tracks : [];
  const comp = L && valid.length > 1 ? `
    <div class="comp">
      <div class="comp-bar">${valid.map(st => { const t = tracks.find(x => x.id === st.id); return `<i style="width:${(st.balance / L.balance) * 100}%;background:${kindColor(t)}" title="${esc(t.name || '')}"></i>`; }).join('')}</div>
      <div class="comp-legend">${valid.map(st => { const t = tracks.find(x => x.id === st.id); return `<span><i style="background:${kindColor(t)}"></i>${esc(t.name || TRACK_KINDS[t.kind]?.label || '')} <b>${((st.balance / L.balance) * 100).toFixed(0)}%</b></span>`; }).join('')}</div>
    </div>` : '';

  const summary = L ? `
    <section class="card summary">
      <div class="summary-top">
        <div>
          <span class="muted small">יתרה כוללת <span class="badge">הערכה</span></span>
          <div class="big-num">${countUp(money(L.balance, { approx: true }))}</div>
          <span class="muted small">${L.reportedCount === L.tracks.length ? 'מבוסס על דוח יתרות ' + esc(fmtDate(d.mortgage.updated)) : L.reportedCount ? `${L.reportedCount} מתוך ${L.tracks.length} מסלולים לפי דוח` : 'מחושב מנתוני המסלולים'}</span>
        </div>
        <div class="paid">
          <div class="progress"><i style="width:${L.paidPct}%"></i></div>
          <span class="small">${pct(L.paidPct, 0)} מהקרן נפרע</span>
        </div>
      </div>
      ${comp}
      ${payoffNote(d)}
      <dl class="kv cols">
        <div><dt>החזר חודשי</dt><dd>${money(L.monthlyPayment, { approx: true })}</dd></div>
        <div><dt>סיום</dt><dd>${esc(fmtMonthYear(L.endDate))}</dd></div>
        <div><dt>נותרו</dt><dd>${esc(durationHe(L.monthsLeft))}</dd></div>
        <div><dt>ריבית עתידית</dt><dd class="neg">${money(L.futureInterest, { approx: true })}</dd></div>
        ${anyLinked ? `<div><dt>הצמדה עתידית</dt><dd class="neg">${money(L.futureIndexation, { approx: true })}</dd></div>` : ''}
        <div><dt>סכום מקורי</dt><dd>${money(L.original)}</dd></div>
      </dl>
    </section>` : `<div class="card">${emptyState('alert', 'חסרים נתונים במסלולים כדי לחשב')}</div>`;

  const list = tracks.map(t => {
    const st = isTrackValid(t) ? trackStatus(t, todayISO(), opts) : null;
    const kind = TRACK_KINDS[t.kind] || TRACK_KINDS.other;
    return `
      <button class="track" data-click="editTrack" data-id="${esc(t.id)}" style="--kc:${kindColor(t)}">
        <span class="track-head">
          <b><i class="kind-dot"></i>${esc(t.name || kind.label)}</b>
          <span class="muted small">${esc(kind.label)} · ${esc(String(t.rate ?? '—'))}% · ${esc(METHODS[t.method] || METHODS.spitzer)}${st && st.linked ? ' · צמוד' : ''}${t.bank && t.bank.nextRateChange && t.bank.nextRateChange >= todayISO() ? ` · שינוי ריבית ב-${esc(fmtDate(t.bank.nextRateChange))}` : ''}</span>
        </span>
        ${st ? `
          <span class="track-bal">${money(st.balance, { approx: true })}</span>
          <span class="track-meta">
            <span>${money(st.nextPayment, { approx: true })} לחודש</span>
            <span>עוד ${esc(durationHe(st.monthsLeft))}</span>
            <span class="${st.reported ? 'ok' : 'muted'}">${st.reported ? icon('check', 12) + ' לפי דוח' : 'הערכה'}</span>
          </span>
          <span class="progress thin"><i style="width:${Math.max(0, Math.min(100, (1 - st.balance / st.original) * 100))}%"></i></span>`
        : `<span class="neg small">חסרים נתונים — לחץ להשלמה</span>`}
      </button>`;
  }).join('');

  const validTracks = tracks.filter(isTrackValid);
  if (!validTracks.find(t => t.id === simState.trackId)) simState.trackId = validTracks[0]?.id || '';
  const sim = validTracks.length ? `
    <details class="card collapsible" ${simState.open ? 'open' : ''} data-click="simToggle">
      <summary><h3>${icon('sparkle', 18)} מה אם אפרע מוקדם?</h3>${icon('chevronDown', 18)}</summary>
      <div class="stack" data-click="noop">
        <div class="grid-2">
          ${field('מסלול', `<select data-change="simTrack">${options(validTracks.map(t => [t.id, t.name || TRACK_KINDS[t.kind]?.label]), simState.trackId)}</select>`)}
          ${field('סכום לפירעון', `<div class="input-money"><input type="number" inputmode="decimal" min="0" step="1000" value="${esc(simState.amount)}" data-input="simAmount" placeholder="50,000"/><span>₪</span></div>`)}
        </div>
        <div id="sim-out">${simOut()}</div>
      </div>
    </details>` : '';

  return `
    ${summary}
    ${chart ? `<div class="card"><div class="card-head"><h3>היתרה לאורך זמן</h3></div>${chart}</div>` : ''}
    <div class="section-head"><h2>מסלולים</h2>
      <div class="row-actions"><button class="btn ghost sm" data-click="balanceReport">${icon('file', 16)} עדכון לפי דוח</button><button class="btn primary sm" data-click="newTrack">${icon('plus', 16)} מסלול</button></div>
    </div>
    <div class="tracks">${list}</div>
    ${sim}
    <div class="card muted-card">
      <div class="card-head"><h3>${icon('info', 16)} על החישוב</h3></div>
      <p class="small muted">כל המספרים כאן הם <b>הערכה</b>. מסלולים צמודים מחושבים לפי הנחת מדד של
        <button class="link" data-click="editInflation">${esc(String(store.state.settings.inflation))}% בשנה</button>.
        כשהריבית בפריים משתנה — עדכן את הריבית במסלול, והחישוב ימשיך מהיתרה של היום. לדיוק מקסימלי אפשר (לא חובה) לטעון מדי פעם דוח יתרות מהבנק — <button class="link" data-click="balanceReport">עדכון לפי דוח</button>.</p>
    </div>
    ${d.manualHist.length ? manualListHTML(d) : ''}`;
}

function simOut() {
  const t = store.state.mortgageTracks.find(x => x.id === simState.trackId);
  const amt = Number(simState.amount);
  if (!t || !(amt > 0)) return `<p class="muted small">הזן סכום כדי לראות כמה תחסוך.</p>`;
  const r = simulatePrepayment(t, amt, todayISO(), { inflation: store.state.settings.inflation });
  if (!r) return '';
  return `
    <div class="sim-grid">
      <div class="sim-box">
        <span class="muted small">אם תשאיר את ההחזר החודשי</span>
        <b>מסיימים ${esc(durationHe(r.shorten.monthsSaved))} מוקדם יותר</b>
        <span>חיסכון בריבית: <b class="pos">${money(r.shorten.interestSaved, { approx: true })}</b></span>
      </div>
      <div class="sim-box">
        <span class="muted small">אם תשאיר את התקופה</span>
        <b>החזר חודשי יורד ב-${money(r.lower.paymentDrop, { approx: true })}</b>
        <span>חיסכון בריבית: <b class="pos">${money(r.lower.interestSaved, { approx: true })}</b></span>
      </div>
    </div>
    <p class="note">לא כולל עמלת פירעון מוקדם — את הסכום המדויק יש לבדוק מול הבנק.</p>`;
}

/* ---------------- manual (total balance only) ---------------- */
function manualHTML(d) {
  const h = d.manualHist;
  const last = h[h.length - 1];
  const first = h[0];
  const chart = h.length > 1 ? lineChart([{ points: h.map(x => ({ x: toDate(x.date), y: Number(x.remainingBalance) })), color: 'var(--accent)', area: true, dots: true }]) : '';
  return `
    <section class="card summary">
      <span class="muted small">יתרת משכנתא</span>
      <div class="big-num">${countUp(money(last.remainingBalance))}</div>
      <span class="muted small">עודכן ${esc(timeAgo(last.date))} (${esc(fmtDate(last.date))})</span>
      ${h.length > 1 ? `<p class="small">ירדה ב-${money(Number(first.remainingBalance) - Number(last.remainingBalance))} מאז ${esc(fmtDate(first.date))}</p>` : ''}
      <div class="row-actions"><button class="btn primary" data-click="newBalance">${icon('plus', 18)} עדכון יתרה</button>${pdfPickerBtn('btn ghost', `${icon('upload', 18)} טעינת דוח יתרות (PDF)`)}</div>
    </section>
    ${chart ? `<div class="card"><div class="card-head"><h3>היתרה לאורך זמן</h3></div>${chart}</div>` : ''}
    <div class="card info">${icon('sparkle', 18)}<p>רוצה שהיתרה תתעדכן לבד כל חודש? <button class="link" data-click="newTrack">הוסף את מסלולי המשכנתא</button> — פעם אחת, ומשם הכל אוטומטי.</p></div>
    ${manualListHTML(d)}`;
}

function manualListHTML(d) {
  return `
    <div class="section-head"><h2>היסטוריית יתרות</h2>${store.state.mortgageTracks.length ? '' : ''}</div>
    <div class="card list">
      ${[...d.manualHist].reverse().map(h => `
        <button class="txn" data-click="editBalance" data-id="${esc(h.id)}">
          <span class="txn-ic">${icon('bank', 18)}</span>
          <span class="txn-main"><span class="txn-cat">${esc(fmtDate(h.date))}</span><span class="txn-sub">${esc(h.note || '')}</span></span>
          <span class="txn-amt">${money(h.remainingBalance)}</span>
        </button>`).join('')}
    </div>`;
}

/* ---------------- forms ---------------- */
function openTrackForm(t = {}) {
  const isEdit = !!t.id;
  const kind = t.kind || 'fixed';
  const years = t.months ? +(t.months / 12).toFixed(2) : '';
  openModal(isEdit ? 'עריכת מסלול' : 'מסלול חדש', `
    <form class="stack" data-submit="saveTrack" data-id="${esc(t.id || '')}">
      <p class="note">${icon('info', 14)} את הנתונים אפשר למצוא בלוח הסילוקין או באפליקציית הבנק.</p>
      ${field('סוג מסלול', `<select name="kind" data-change="trackKind">${options(Object.entries(TRACK_KINDS).map(([k, v]) => [k, v.label]), kind)}</select>`)}
      ${field('שם (לא חובה)', `<input type="text" name="name" value="${esc(t.name || '')}" placeholder="למשל: פריים" maxlength="40"/>`)}
      ${field('סכום מקורי', moneyInput('amount', t.amount, 'required'))}
      <div class="grid-2">
        ${field('ריבית שנתית (%)', `<input type="number" name="rate" inputmode="decimal" step="0.01" min="0" max="30" value="${esc(t.rate ?? '')}" required/>`)}
        ${field('תקופה (שנים)', `<input type="number" name="years" inputmode="decimal" step="0.5" min="1" max="40" value="${esc(years)}" required/>`)}
      </div>
      <div class="grid-2">
        ${field('תאריך תחילה', `<input type="date" name="startDate" value="${esc(t.startDate || '')}" required/>`)}
        ${field('שיטת החזר', `<select name="method">${options(Object.entries(METHODS), t.method || 'spitzer')}</select>`)}
      </div>
      <label class="check"><input type="checkbox" name="linked" id="trk-linked" ${(t.linked ?? TRACK_KINDS[kind].linked) ? 'checked' : ''}/><span>צמוד למדד</span></label>
      ${isEdit ? `<p class="note">שינוי ריבית (למשל עדכון פריים) יחול מהיום והלאה — היתרה עד היום לא תשתנה.</p>` : ''}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only danger-text" data-click="delTrack" data-id="${esc(t.id)}" aria-label="מחיקה" title="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">${isEdit ? 'שמירה' : 'הוספה'}</button>
      </div>
    </form>`);
}

function openBalanceForm(h = {}) {
  const isEdit = !!h.id;
  openModal(isEdit ? 'עריכת יתרה' : 'עדכון יתרת משכנתא', `
    <form class="stack" data-submit="saveBalance" data-id="${esc(h.id || '')}">
      ${field('יתרה לסילוק', moneyInput('remainingBalance', h.remainingBalance, 'required class="big"'), 'כפי שמופיעה באפליקציית הבנק')}
      ${field('נכון לתאריך', `<input type="date" name="date" value="${esc(h.date || todayISO())}" required/>`)}
      ${field('הערה', `<input type="text" name="note" value="${esc(h.note || '')}" placeholder="לא חובה" maxlength="120"/>`)}
      <div class="row-actions">
        ${isEdit ? `<button type="button" class="btn ghost icon-only danger-text" data-click="delBalance" data-id="${esc(h.id)}" aria-label="מחיקה" title="מחיקה">${icon('trash', 18)}</button>` : ''}
        <button type="submit" class="btn primary grow">שמירה</button>
      </div>
    </form>`);
}

function openReportForm() {
  const tracks = store.state.mortgageTracks.filter(isTrackValid);
  const opts = { inflation: store.state.settings.inflation };
  openModal('עדכון לפי דוח יתרות', `
    <div class="stack">
      ${pdfPickerBtn('btn primary block', `${icon('upload', 18)} בחירת קובץ PDF מהבנק`)}
      <p class="note">${icon('info', 14)} הדוח נקרא ומנותח בתוך המכשיר שלך בלבד — הקובץ לא נשלח לשום מקום. נתמך כרגע: "פירוט יתרות ועמלות פירעון מוקדם" של לאומי למשכנתאות.</p>
    </div>
    ${tracks.length ? `<details class="manual-report"><summary>או הזנה ידנית של היתרות</summary>
    <form class="stack" data-submit="saveReport">
      <p class="note">${icon('info', 14)} מעתיקים מהדוח את היתרה של כל מסלול. שדה ריק = ללא שינוי.</p>
      ${field('נכון לתאריך', `<input type="date" name="date" value="${todayISO()}" required/>`)}
      ${tracks.map(t => {
        const est = trackStatus(t, todayISO(), opts);
        return field(t.name || TRACK_KINDS[t.kind]?.label || 'מסלול', moneyInput('b_' + t.id, '', `placeholder="${esc(String(est.balance))}"`), `הערכה נוכחית: ${money(est.balance, { approx: true })}`);
      }).join('')}
      <button type="submit" class="btn primary block">שמירה</button>
    </form></details>` : ''}`);
}

/* ---------------- balance report from a PDF (parsed on the device) ---------------- */
const pdfPickerBtn = (cls, inner) =>
  `<label class="${cls} file-btn">${inner}<input type="file" accept="application/pdf,.pdf" multiple data-change="pickReport" hidden/></label>`;

function payoffNote(d) {
  const last = d.manualHist.filter(h => h.payoff).pop();
  if (!last || d.manualHist[d.manualHist.length - 1] !== last) return '';
  return `<p class="small muted">לפי דוח הבנק מ-${esc(fmtDate(last.date))}: לסילוק מלא ${money(last.payoff)}${last.fees ? ` + עמלות פירעון מוקדם ${money(last.fees)}` : ''}</p>`;
}

let review = null; // { report, targets: [trackId|'new'|'skip'], removeIds: Set, updateDetails }

function openReview(report) {
  const tracks = store.state.mortgageTracks;
  const matched = matchTracks(report.rows, tracks);
  review = {
    report,
    targets: matched.map(id => id || 'new'),
    removeIds: new Set(),
    updateDetails: true,
  };
  // existing tracks that nothing in the report points to: if the report brings new tracks,
  // the old ones are most likely the same loan entered by hand → suggest removing them (avoids counting twice)
  const untouched = tracks.filter(t => !review.targets.includes(t.id));
  if (review.targets.includes('new')) untouched.forEach(t => review.removeIds.add(t.id));
  openModal('דוח יתרות — בדיקה ואישור', `<div id="review-body">${reviewHTML()}</div>`, { wide: true });
}

function reviewHTML() {
  const { report, targets, removeIds } = review;
  const tracks = store.state.mortgageTracks;
  const T = report.totals;
  const trackOpts = (i) => options([
    ['new', 'מסלול חדש'],
    ...tracks.map(t => [t.id, 'עדכון: ' + (t.name || TRACK_KINDS[t.kind]?.label || 'מסלול')]),
    ['skip', 'לא לייבא'],
  ], targets[i]);
  const rows = report.rows.map((r, i) => {
    const t = r.track;
    return `
      <div class="rep-row ${targets[i] === 'skip' ? 'off' : ''}">
        <div class="rep-head">
          <b>${esc(t.name)}</b>
          <span class="rep-bal">${money(r.balance)}</span>
        </div>
        <span class="muted small">${esc(TRACK_KINDS[t.kind].label)} · ${esc(String(t.rate))}% · ${esc(METHODS[t.method])} · מקורי ${money(t.amount)} · עד ${esc(fmtMonthYear(r.raw.endDate))}</span>
        <span class="muted small">החזר ${money(r.payment)}${r.raw.indexation ? ` · מתוכה הצמדה ${money(r.raw.indexation)}` : ''}${r.nextRateChange ? ` · שינוי ריבית ב-${esc(fmtDate(r.nextRateChange))}` : ''}</span>
        <select data-change="reviewTarget" data-i="${i}" aria-label="מה לעשות עם ${esc(t.name)}">${trackOpts(i)}</select>
      </div>`;
  }).join('');
  const untouched = tracks.filter(t => !targets.includes(t.id));
  return `
    <div class="stack">
      <p class="note">${icon('check', 14)} נקרא במכשיר בלבד · נכון ל-${esc(fmtDate(report.asOf))} · ${report.rows.length} מסלולים</p>
      <dl class="kv cols">
        <div><dt>יתרת קרן + הצמדה</dt><dd>${money(T.balance)}</dd></div>
        <div><dt>לסילוק מלא היום</dt><dd>${money(T.payoff)}</dd></div>
        <div><dt>עמלות פירעון מוקדם</dt><dd>${money(T.fees)}</dd></div>
        <div><dt>החזר חודשי</dt><dd>${money(T.payment)}</dd></div>
      </dl>
      <div class="rep-list">${rows}</div>
      ${untouched.length ? `
        <div class="card muted-card">
          <b class="small">מסלולים קיימים שלא מופיעים בדוח</b>
          ${untouched.map(t => `<label class="check"><input type="checkbox" data-change="reviewRemove" data-id="${esc(t.id)}" ${removeIds.has(t.id) ? 'checked' : ''}/><span>להסיר את "${esc(t.name || TRACK_KINDS[t.kind]?.label || 'מסלול')}"</span></label>`).join('')}
          <p class="note">אם הזנת בעבר את אותה משכנתא ידנית — כדאי להסיר, אחרת היא תיספר פעמיים.</p>
        </div>` : ''}
      ${targets.some(x => x !== 'new' && x !== 'skip') ? `<label class="check"><input type="checkbox" data-change="reviewDetails" ${review.updateDetails ? 'checked' : ''}/><span>לעדכן גם את פרטי המסלולים (ריבית, סכום, תאריכים) לפי הדוח</span></label>` : ''}
      <button class="btn primary block" data-click="applyReview">${icon('check', 18)} אישור ועדכון</button>
    </div>`;
}

function rerenderReview() { const b = document.getElementById('review-body'); if (b) b.innerHTML = reviewHTML(); }

async function applyReview() {
  const { report, targets, removeIds, updateDetails } = review;
  const date = report.asOf || todayISO();
  const opts = { inflation: store.state.settings.inflation };
  closeModal();
  let n = 0;
  const touched = new Set();
  for (const [i, r] of report.rows.entries()) {
    const target = targets[i];
    if (target === 'skip') continue;
    n++;
    const anchor = { date, balance: r.balance, source: 'pdf' };
    const bank = { asOf: date, payoff: r.payoff, fees: r.fees, payment: r.payment, nextRateChange: r.nextRateChange || null };
    if (target === 'new') {
      await store.add('mortgageTracks', { ...r.track, anchors: [anchor], bank });
    } else {
      const old = store.state.mortgageTracks.find(t => t.id === target);
      if (!old) continue;
      touched.add(old.id);
      const anchors = [...(old.anchors || []).filter(a => a.date !== date), anchor];
      const details = updateDetails ? { ...r.track } : { bankRef: r.track.bankRef };
      await store.update('mortgageTracks', old.id, { ...details, anchors, bank });
    }
  }
  for (const id of removeIds) if (!touched.has(id)) await store.remove('mortgageTracks', id);
  if (!n) return toast('לא יובא דבר');
  // a dated total for the history chart (tracks that aren't in the report are estimated)
  let total = report.rows.reduce((a, r, i) => a + (targets[i] === 'skip' ? 0 : r.balance), 0);
  store.state.mortgageTracks.filter(t => isTrackValid(t) && !touched.has(t.id) && !removeIds.has(t.id) && !report.rows.some(r => r.ref === t.bankRef))
    .forEach(t => { total += trackStatus(t, date, opts).balance; });
  const hist = { date, remainingBalance: Math.round(total), payoff: report.totals.payoff, fees: report.totals.fees, note: 'לפי דוח יתרות (PDF)' };
  const same = store.state.mortgageHistory.find(h => h.date === date && h.note === hist.note);
  if (same) await store.update('mortgageHistory', same.id, hist); else await store.add('mortgageHistory', hist);
  review = null;
  haptic();
  toast(`עודכנו ${n} מסלולים לפי הדוח`);
}

/* ---------------- actions ---------------- */
Object.assign(actions, {
  newTrack: () => openTrackForm(),
  editTrack: (el) => { const t = store.state.mortgageTracks.find(x => x.id === el.dataset.id); if (t) openTrackForm(t); },
  trackKind: (el) => { const k = TRACK_KINDS[el.value]; const cb = document.getElementById('trk-linked'); if (k && cb) cb.checked = k.linked; },
  async saveTrack(form) {
    const f = readForm(form);
    if (!(f.amount > 0) || !(f.years > 0) || f.rate == null || !f.startDate) return toast('נא למלא סכום, ריבית, תקופה ותאריך');
    const data = {
      name: f.name || '', kind: f.kind, amount: f.amount, rate: f.rate, months: Math.round(f.years * 12),
      startDate: f.startDate, method: f.method, linked: !!f.linked,
    };
    const id = form.dataset.id;
    closeModal();
    if (id) {
      const old = store.state.mortgageTracks.find(x => x.id === id);
      let anchors = old.anchors || [];
      const rateChanged = Number(old.rate) !== Number(data.rate);
      const structural = ['amount', 'months', 'startDate', 'method', 'linked', 'kind'].some(k => String(old[k] ?? '') !== String(data[k] ?? ''));
      // a rate change applies from today: freeze today's balance so the past doesn't change
      if (rateChanged && !structural && isTrackValid(old) && todayISO() > old.startDate) {
        const st = trackStatus(old, todayISO(), { inflation: store.state.settings.inflation });
        anchors = [...anchors.filter(a => a.date !== todayISO()), { date: todayISO(), balance: st.balance, auto: true }];
      }
      await store.update('mortgageTracks', id, { ...data, anchors });
    } else {
      await store.add('mortgageTracks', { ...data, anchors: [] });
    }
    toast('נשמר');
  },
  async delTrack(el) {
    if (!(await confirmDialog('למחוק את המסלול?', { title: 'מחיקת מסלול', confirmText: 'מחיקה', danger: true }))) return;
    closeModal();
    await store.remove('mortgageTracks', el.dataset.id);
    toast('המסלול נמחק');
  },
  newBalance: () => openBalanceForm(),
  editBalance: (el) => { const h = store.state.mortgageHistory.find(x => x.id === el.dataset.id); if (h) openBalanceForm(h); },
  async saveBalance(form) {
    const f = readForm(form);
    if (f.remainingBalance == null || !f.date) return toast('נא למלא יתרה ותאריך');
    const data = { date: f.date, remainingBalance: f.remainingBalance, note: f.note || '' };
    closeModal();
    if (form.dataset.id) await store.update('mortgageHistory', form.dataset.id, data);
    else await store.add('mortgageHistory', data);
    toast('נשמר');
  },
  async delBalance(el) {
    const h = store.state.mortgageHistory.find(x => x.id === el.dataset.id);
    closeModal();
    await store.remove('mortgageHistory', el.dataset.id);
    const { id, createdAt, updatedAt, ...data } = h;
    toast('נמחק', { undo: () => store.set('mortgageHistory', id, data) });
  },
  balanceReport: () => openReportForm(),
  async pickReport(input) {
    const files = [...(input.files || [])];
    input.value = '';
    if (!files.length) return;
    toast('קורא את הדוח…');
    try {
      const pages = [];
      for (const f of files) {
        if (f.size > 25 * 1024 * 1024) throw Object.assign(new Error('big'), { code: 'big' });
        pages.push(...await pdfToPages(f));
      }
      const report = parseBankReport(pages);
      if (!report || !report.rows.length) {
        return toast('לא נמצא בקובץ דוח יתרות שאני מכיר. אפשר להזין את היתרות ידנית.', { kind: 'error' });
      }
      openReview(report);
    } catch (e) {
      console.error(e);
      const msg = e && e.name === 'PasswordException' ? 'הקובץ מוגן בסיסמה — פתח אותו ושמור עותק בלי סיסמה'
        : e && e.code === 'big' ? 'הקובץ גדול מדי' : 'לא הצלחתי לקרוא את הקובץ';
      toast(msg, { kind: 'error' });
    }
  },
  reviewTarget: (el) => {
    const i = Number(el.dataset.i);
    const prev = review.targets[i];
    // one existing track can receive only one row
    if (el.value !== 'new' && el.value !== 'skip') review.targets = review.targets.map((t, j) => (j !== i && t === el.value ? 'new' : t));
    review.targets[i] = el.value;
    if (el.value !== 'new' && el.value !== 'skip') review.removeIds.delete(el.value);
    if (prev !== 'new' && prev !== 'skip' && review.targets.includes('new')) review.removeIds.add(prev);
    rerenderReview();
  },
  reviewRemove: (el) => { if (el.checked) review.removeIds.add(el.dataset.id); else review.removeIds.delete(el.dataset.id); },
  reviewDetails: (el) => { review.updateDetails = el.checked; },
  applyReview: () => applyReview(),
  async saveReport(form) {
    const f = readForm(form);
    if (!f.date) return toast('נא לבחור תאריך');
    const tracks = store.state.mortgageTracks.filter(isTrackValid);
    const opts = { inflation: store.state.settings.inflation };
    let total = 0, changed = 0;
    closeModal();
    for (const t of tracks) {
      const v = f['b_' + t.id];
      if (v != null && v >= 0) {
        changed++;
        total += v;
        const anchors = [...(t.anchors || []).filter(a => a.date !== f.date), { date: f.date, balance: v }];
        await store.update('mortgageTracks', t.id, { anchors });
      } else {
        total += trackStatus(t, f.date, opts).balance;
      }
    }
    if (!changed) return toast('לא הוזנו יתרות');
    await store.add('mortgageHistory', { date: f.date, remainingBalance: Math.round(total), note: 'לפי דוח יתרות' });
    toast('היתרות עודכנו');
  },
  simTrack: (el) => { simState.trackId = el.value; const o = document.getElementById('sim-out'); if (o) o.innerHTML = simOut(); },
  simAmount: (el) => { simState.amount = el.value; const o = document.getElementById('sim-out'); if (o) o.innerHTML = simOut(); },
  simToggle: (el, e) => { if (e.target.closest('summary')) setTimeout(() => { simState.open = el.open; }, 0); },
  noop: () => {},
  async editInflation() {
    const v = prompt('הנחת מדד שנתית (%) למסלולים צמודים', String(store.state.settings.inflation));
    if (v == null) return;
    const n = Number(v);
    if (isNaN(n) || n < -5 || n > 20) return toast('ערך לא תקין');
    await store.saveSettings({ inflation: n });
  },
});
