/* ============================================================
   Bank balance report reader — runs 100% on the device.
   The PDF is opened locally with pdf.js (bundled in js/vendor),
   nothing is uploaded anywhere.

   Supported today: Leumi Mortgages "פירוט יתרות ועמלות פירעון מוקדם"
   (a table: one column per sub-loan "משנה N", one row per field).
   ============================================================ */

/* ---------------- PDF → positioned text items ---------------- */
let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('./vendor/pdfjs/pdf.min.mjs').then(m => {
      m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return m;
    });
  }
  return pdfjsPromise;
}

/** Read a PDF File/ArrayBuffer into pages of {s, x, y, w}. */
export async function pdfToPages(fileOrBuffer) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pages.push(tc.items
      .filter(it => it.str && it.str.trim())
      .map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0 })));
  }
  doc.destroy();
  return pages;
}

/* ---------------- helpers ---------------- */
const norm = (s) => String(s).replace(/[\s"'״׳()\[\]:.,*\-–]/g, '');
const num = (s) => {
  const m = String(s || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
/** 'DD/MM/YYYY' → 'YYYY-MM-DD' */
const isoDate = (s) => {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const cx = (it) => it.x + it.w / 2;

/** Group items into text lines by y (tolerance in PDF points). */
function lines(items, tol = 2.5) {
  const out = [];
  for (const it of [...items].sort((a, b) => b.y - a.y)) {
    const l = out.find(l => Math.abs(l.y - it.y) <= tol);
    if (l) l.items.push(it); else out.push({ y: it.y, items: [it] });
  }
  out.forEach(l => { l.items.sort((a, b) => b.x - a.x); l.text = l.items.map(i => i.s).join(' '); });
  return out;
}

/* ---------------- Leumi Mortgages layout ---------------- */
// field key → label (matched after removing spaces/punctuation)
const ROWS = [
  ['amount', 'סכום מתן'],
  ['loanDate', 'תאריך מתן'],
  ['firstPayment', 'מועד תשלום ראשון'],
  ['loanType', 'סוג הלוואה'],
  ['endDate', 'תאריך סיום'],
  ['payment', 'גובה החזר חודשי'],
  ['rate', 'ריבית שנתית להלוואה'],
  ['method', 'שיטת פירעון ההלוואה'],
  ['linkage', 'בסיס הצמדה'],
  ['rateType', 'סוג ריבית'],
  ['rateBase', 'הבסיס ושיעור התוספת'],
  ['rateChangeEvery', 'תדירות שינוי הריבית'],
  ['nextRateChange', 'מועד שינוי הריבית הקרוב'],
  ['fees', 'סהכ עמלות פירעון מוקדם'],
  ['principal', 'יתרת קרן'],
  ['indexation', 'שיערוך קרן'],
  ['accrued', 'ריבית לסילוק'],
  ['arrears', 'סהכ חוב פיגורים'],
  ['payoff', 'סהכ יתרה לסילוק'],
].map(([k, label]) => [k, norm(label)]);

function isLeumiReport(items) {
  const all = norm(items.map(i => i.s).join(''));
  return all.includes(norm('פירוט יתרות')) && all.includes(norm('מספר משנה'));
}

/** Parse one report page. Returns { loanNo, asOf, subs: [...] } or null. */
function parseLeumiPage(items) {
  if (!isLeumiReport(items)) return null;
  const L = lines(items);

  // header: loan number + "ליום" date
  const head = L.find(l => norm(l.text).includes(norm('פירוט יתרות')));
  const loanNo = head ? (head.items.map(i => i.s).find(s => /^\d[\d-]{6,}\d$/.test(s.trim())) || '').trim() : '';
  const asOf = head ? isoDate(head.items.filter(i => /\d{2}\/\d{2}\/\d{4}/.test(i.s)).map(i => i.s)[0]) : null;

  // column header row: "מספר משנה | משנה 1 | משנה 2 | ... | סה"כ להלוואה"
  const hdr = L.find(l => norm(l.text).startsWith(norm('מספר משנה')) || l.items.some(i => norm(i.s) === norm('מספר משנה')));
  if (!hdr) return null;
  const labelItem = hdr.items.find(i => norm(i.s) === norm('מספר משנה'));
  const cols = [];
  hdr.items.forEach(i => {
    if (norm(i.s) === norm('משנה')) {
      const n = hdr.items.find(j => /^\d+$/.test(j.s.trim()) && Math.abs(cx(j) - cx(i)) < 40 && j.x < i.x);
      cols.push({ c: cx(i), sub: n ? Number(n.s) : null, left: Math.min(i.x, n ? n.x : i.x) });
    } else if (/^משנה\s*\d+$/.test(i.s.trim())) {
      cols.push({ c: cx(i), sub: num(i.s), left: i.x });
    } else if (norm(i.s).includes(norm('סהכ להלוואה'))) {
      cols.push({ c: cx(i), sub: 'total', left: i.x });
    }
  });
  if (!cols.some(c => typeof c.sub === 'number')) return null;
  // the label column starts a little right of the right-most data column
  const colRight = Math.max(...hdr.items.filter(i => i !== labelItem && i.x < (labelItem ? labelItem.x : Infinity)).map(i => i.x + i.w));
  const labelEdge = colRight + 20;

  const colOf = (it) => {
    let best = null, bd = Infinity;
    for (const c of cols) { const d = Math.abs(cx(it) - c.c); if (d < bd) { bd = d; best = c; } }
    return best;
  };

  // rows: label lines in the label column
  const labelItems = items.filter(i => i.x >= labelEdge && i.y < hdr.y - 2);
  const labelLines = lines(labelItems, 2.5);
  const valueItems = items.filter(i => i.x + i.w < labelEdge + 5 && i.y < hdr.y - 2);

  const values = {}; // key → { sub → string }
  for (const [key, label] of ROWS) {
    const ln = labelLines.find(l => norm(l.text).includes(label));
    if (!ln) continue;
    const row = {};
    for (const it of valueItems) {
      if (Math.abs(it.y - ln.y) > 4) continue;
      const c = colOf(it);
      if (!c || c.sub == null) continue;
      row[c.sub] = row[c.sub] ? row[c.sub] + ' ' + it.s : it.s;
    }
    values[key] = row;
  }

  const subs = cols.filter(c => typeof c.sub === 'number').map(c => c.sub)
    .filter(n => values.amount && values.amount[n] != null)
    .sort((a, b) => a - b)
    .map(n => {
      const v = (k) => (values[k] || {})[n];
      return {
        sub: n,
        amount: num(v('amount')),
        loanDate: isoDate(v('loanDate')),
        firstPayment: isoDate(v('firstPayment')),
        endDate: isoDate(v('endDate')),
        loanType: (v('loanType') || '').trim(),
        payment: num(v('payment')),
        rate: num(v('rate')),
        method: /קרן\s*שווה/.test(v('method') || '') ? 'equal' : 'spitzer',
        linkage: (v('linkage') || '').trim(),
        rateType: (v('rateType') || '').trim(),
        rateBase: (v('rateBase') || '').trim(),
        nextRateChange: isoDate(v('nextRateChange')),
        principal: num(v('principal')) || 0,
        indexation: num(v('indexation')) || 0,
        accrued: num(v('accrued')) || 0,
        arrears: num(v('arrears')) || 0,
        fees: num(v('fees')) || 0,
        payoff: num(v('payoff')),
      };
    });
  if (!subs.length) return null;
  const total = (k) => num((values[k] || {}).total);
  return { loanNo, asOf, subs, totals: { payoff: total('payoff'), fees: total('fees') } };
}

/* ---------------- report → app tracks ---------------- */
const pad = (n) => String(n).padStart(2, '0');
function prevMonthISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 2, 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(Math.min(d, 28))}`;
}
function monthsInclusive(fromISO, toISO) {
  const [y1, m1] = fromISO.split('-').map(Number);
  const [y2, m2] = toISO.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + 1;
}

const SHORT_KIND = { prime: 'פריים', fixed: 'קל"צ', fixedLinked: 'ק"צ', variable: 'משתנה', variableLinked: 'משתנה צמודה', other: 'מסלול' };

/** Turn one parsed sub-loan into the app's track fields. */
export function subToTrack(s, loanNo) {
  const linked = /מדד|צמוד/.test(s.linkage) && !/לא\s*צמוד/.test(s.linkage);
  const variable = /משתנ/.test(s.rateType);
  const prime = /פריים/.test(s.rateBase);
  const kind = prime ? 'prime' : variable ? (linked ? 'variableLinked' : 'variable') : (linked ? 'fixedLinked' : 'fixed');
  // the engine counts payments from startDate: one month before the first payment
  const startDate = s.firstPayment ? prevMonthISO(s.firstPayment) : s.loanDate;
  const months = s.firstPayment && s.endDate ? monthsInclusive(s.firstPayment, s.endDate) : null;
  const type = s.loanType.replace(/^פרטית בתנאי\s*/, '').trim();
  return {
    name: `${type ? type + ' · ' : ''}${SHORT_KIND[kind]}`.slice(0, 40),
    kind, linked, method: s.method,
    amount: s.amount, rate: s.rate, months, startDate,
    bankRef: `${String(loanNo || '').slice(-5)}/${s.sub}`,
  };
}

/**
 * Parse all pages of one or more PDFs.
 * Returns { asOf, rows: [{ ref, loanNo, sub, track, balance, payoff, fees, payment, nextRateChange, raw }], totals }
 * balance = principal + CPI indexation (what the loan "is" after the last payment);
 * payoff = what the bank would take today to close it (incl. accrued interest, before fees).
 */
export function parseBankReport(pages) {
  const reports = pages.map(parseLeumiPage).filter(Boolean);
  if (!reports.length) return null;
  const seen = new Set();
  const rows = [];
  for (const r of reports) {
    for (const s of r.subs) {
      const track = subToTrack(s, r.loanNo);
      if (seen.has(track.bankRef + r.asOf)) continue; // same page twice
      seen.add(track.bankRef + r.asOf);
      rows.push({
        ref: track.bankRef, loanNo: r.loanNo, sub: s.sub, asOf: r.asOf, track,
        balance: Math.round((s.principal + s.indexation) * 100) / 100,
        payoff: s.payoff, fees: s.fees, payment: s.payment, nextRateChange: s.nextRateChange,
        raw: s,
      });
    }
  }
  // same name twice (e.g. two fixed sub-loans) → add the sub-loan number
  const dup = rows.map(r => rows.filter(x => x.track.name === r.track.name).length > 1);
  rows.forEach((r, i) => { if (dup[i]) r.track.name = `${r.track.name} (${r.sub})`; });
  const asOf = reports.map(r => r.asOf).filter(Boolean).sort().pop() || null;
  const sum = (k) => Math.round(rows.reduce((a, r) => a + (Number(r[k]) || 0), 0) * 100) / 100;
  const opFees = reports.length * 60; // a single operational fee per loan (listed only in the total column)
  const feeTotals = reports.reduce((a, r) => a + (r.totals.fees || 0), 0);
  return {
    asOf, rows,
    totals: { balance: sum('balance'), payoff: sum('payoff'), payment: sum('payment'), fees: feeTotals || (sum('fees') + opFees) },
  };
}

/** Pick the most likely existing track for each report row (bankRef first, then similar original amount). */
export function matchTracks(rows, tracks) {
  const used = new Set();
  const out = rows.map(r => {
    const t = tracks.find(t => t.bankRef && t.bankRef === r.ref && !used.has(t.id));
    if (t) used.add(t.id);
    return t ? t.id : '';
  });
  rows.forEach((r, i) => {
    if (out[i]) return;
    const cand = tracks.filter(t => !used.has(t.id) && !t.bankRef && Number(t.amount) > 0)
      .map(t => ({ t, d: Math.abs(Number(t.amount) - r.track.amount) / r.track.amount }))
      .filter(x => x.d < 0.02)
      .sort((a, b) => a.d - b.d)[0];
    if (cand) { out[i] = cand.t.id; used.add(cand.t.id); }
  });
  return out;
}
