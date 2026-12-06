/* ============================================================
   Mortgage engine — pure functions, no DOM, no Firebase.
   Supports multiple tracks (מסלולים), Spitzer / equal-principal,
   optional CPI linkage (with an assumed annual inflation rate),
   and "anchors": a real balance taken from the bank's report,
   from which the projection continues. Everything here is an
   ESTIMATE and the UI labels it as such.
   ============================================================ */

export const TRACK_KINDS = {
  prime:          { label: 'פריים',               linked: false },
  fixed:          { label: 'קבועה לא צמודה (קל"צ)', linked: false },
  fixedLinked:    { label: 'קבועה צמודה (ק"צ)',     linked: true  },
  variable:       { label: 'משתנה לא צמודה',       linked: false },
  variableLinked: { label: 'משתנה צמודה',          linked: true  },
  other:          { label: 'אחר',                  linked: false },
};

export const METHODS = { spitzer: 'שפיצר', equal: 'קרן שווה' };

/** Parse 'YYYY-MM-DD' as a local date (never UTC). */
export function parseDate(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const [y, m, d] = String(s).split('-').map(Number);
  if (!y || !m) return null;
  return new Date(y, m - 1, d || 1);
}

/** Number of monthly payments that fell due between `from` and `to`. */
export function monthsBetween(from, to) {
  const a = parseDate(from), b = parseDate(to);
  if (!a || !b) return 0;
  let k = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) k -= 1;
  return Math.max(0, k);
}

export function addMonths(date, n) {
  const d = parseDate(date);
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), 28));
}

const monthlyInflation = (annualPct) => Math.pow(1 + (Number(annualPct) || 0) / 100, 1 / 12) - 1;

/** One month of amortization. Mutates nothing; returns the row. */
function stepMonth(balance, monthsLeft, r, infl, method, fixedPayment) {
  const indexation = balance * infl;
  const b = balance + indexation;
  const interest = b * r;
  let principal, payment;
  if (fixedPayment != null) {
    payment = Math.min(fixedPayment, b + interest);
    principal = payment - interest;
  } else if (method === 'equal') {
    principal = b / monthsLeft;
    payment = principal + interest;
  } else {
    payment = r ? (b * r) / (1 - Math.pow(1 + r, -monthsLeft)) : b / monthsLeft;
    principal = payment - interest;
  }
  return { indexation, interest, principal, payment, balance: Math.max(0, b - principal) };
}

/** Where the projection starts: the original loan, or the latest anchor up to `asOf`. */
function baseOf(track, asOf) {
  const months = Math.round(Number(track.months) || 0);
  const anchors = (track.anchors || [])
    .filter(a => a && a.date && (!asOf || a.date <= asOf))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = anchors[anchors.length - 1];
  if (last) {
    const done = monthsBetween(track.startDate, last.date);
    return { date: last.date, balance: Number(last.balance) || 0, monthsLeft: Math.max(0, months - done), anchored: true, reported: !last.auto };
  }
  return { date: track.startDate, balance: Number(track.amount) || 0, monthsLeft: months, anchored: false };
}

function trackParams(track, opts) {
  const kind = TRACK_KINDS[track.kind] || TRACK_KINDS.other;
  const linked = track.linked != null ? !!track.linked : kind.linked;
  return {
    r: (Number(track.rate) || 0) / 100 / 12,
    infl: linked ? monthlyInflation(opts.inflation) : 0,
    method: track.method === 'equal' ? 'equal' : 'spitzer',
    linked,
  };
}

export function isTrackValid(t) {
  return t && Number(t.amount) > 0 && Number(t.months) > 0 && parseDate(t.startDate);
}

/**
 * Status of a single track at date `asOf` (default: today).
 * opts.inflation = assumed annual CPI % for linked tracks.
 */
export function trackStatus(track, asOf, opts = {}) {
  if (!isTrackValid(track)) return null;
  const today = asOf || isoToday();
  const { r, infl, method, linked } = trackParams(track, opts);
  const base = baseOf(track, today);
  const steps = Math.min(monthsBetween(base.date, today), base.monthsLeft);
  let bal = base.balance, left = base.monthsLeft;
  let paidInterest = 0, paidIndexation = 0;
  for (let i = 0; i < steps && left > 0; i++) {
    const row = stepMonth(bal, left, r, infl, method);
    paidInterest += row.interest; paidIndexation += row.indexation;
    bal = row.balance; left--;
  }
  // future: next payment + remaining interest
  let next = null, futureInterest = 0, futureIndexation = 0, b2 = bal, l2 = left;
  while (l2 > 0 && b2 > 0.5) {
    const row = stepMonth(b2, l2, r, infl, method);
    if (!next) next = row;
    futureInterest += row.interest; futureIndexation += row.indexation;
    b2 = row.balance; l2--;
  }
  const endDate = addMonths(track.startDate, Math.round(Number(track.months)));
  return {
    id: track.id,
    balance: Math.round(bal),
    monthsLeft: left,
    monthsTotal: Math.round(Number(track.months)),
    nextPayment: next ? Math.round(next.payment) : 0,
    futureInterest: Math.round(futureInterest),
    futureIndexation: Math.round(futureIndexation),
    endDate,
    anchored: base.anchored,
    reported: !!base.reported,   // anchored by a real figure from the bank (not by an automatic rate-change freeze)
    anchorDate: base.anchored ? base.date : null,
    linked,
    original: Number(track.amount) || 0,
  };
}

/** Totals over all valid tracks. */
export function loanStatus(tracks, asOf, opts = {}) {
  const rows = (tracks || []).map(t => trackStatus(t, asOf, opts)).filter(Boolean);
  if (!rows.length) return null;
  const sum = k => rows.reduce((s, x) => s + (x[k] || 0), 0);
  const original = sum('original');
  const balance = sum('balance');
  const endDate = rows.reduce((a, x) => (!a || x.endDate > a ? x.endDate : a), null);
  return {
    tracks: rows,
    balance,
    original,
    monthlyPayment: sum('nextPayment'),
    futureInterest: sum('futureInterest'),
    futureIndexation: sum('futureIndexation'),
    paidPct: original ? Math.max(0, Math.min(100, (1 - balance / original) * 100)) : 0,
    endDate,
    monthsLeft: Math.max(...rows.map(x => x.monthsLeft)),
    anchored: rows.every(x => x.anchored),
    reportedCount: rows.filter(x => x.reported).length,
  };
}

/** Yearly projection of the total balance from today until payoff (for the chart). */
export function balanceProjection(tracks, asOf, opts = {}) {
  const today = asOf || isoToday();
  const valid = (tracks || []).filter(isTrackValid);
  if (!valid.length) return [];
  const states = valid.map(t => {
    const p = trackParams(t, opts);
    const base = baseOf(t, today);
    const steps = Math.min(monthsBetween(base.date, today), base.monthsLeft);
    let bal = base.balance, left = base.monthsLeft;
    for (let i = 0; i < steps && left > 0; i++) { bal = stepMonth(bal, left, p.r, p.infl, p.method).balance; left--; }
    return { ...p, bal, left };
  });
  const start = parseDate(today);
  const points = [{ date: start, balance: Math.round(states.reduce((s, x) => s + x.bal, 0)) }];
  for (let m = 1; m <= 600; m++) {
    let total = 0, alive = false;
    for (const s of states) {
      if (s.left > 0 && s.bal > 0.5) {
        s.bal = stepMonth(s.bal, s.left, s.r, s.infl, s.method).balance; s.left--; alive = true;
      }
      total += s.bal;
    }
    if (m % 12 === 0 || !alive) points.push({ date: new Date(start.getFullYear(), start.getMonth() + m, 1), balance: Math.round(total) });
    if (!alive) break;
  }
  return points;
}

/**
 * Early-repayment simulation on one track (today).
 * Returns two options: keep the payment and shorten the term,
 * or keep the term and lower the payment. Fees are NOT included.
 */
export function simulatePrepayment(track, lump, asOf, opts = {}) {
  const st = trackStatus(track, asOf, opts);
  if (!st || !(lump > 0) || st.monthsLeft <= 0) return null;
  const { r, infl, method } = trackParams(track, opts);

  // regular schedule for the remaining term (payment recalculated monthly)
  const keepTerm = (bal) => {
    let interest = 0, first = null;
    for (let left = st.monthsLeft; left > 0 && bal > 0.5; left--) {
      const row = stepMonth(bal, left, r, infl, method);
      if (!first) first = row;
      interest += row.interest; bal = row.balance;
    }
    return { interest, firstPayment: first ? first.payment : 0 };
  };
  // keep today's payment (indexed for linked tracks) => shorter term
  const keepPayment = (bal) => {
    let interest = 0, months = 0;
    const pay = st.nextPayment;
    while (bal > 0.5 && months < 1200) {
      const b = bal * (1 + infl);
      const it = b * r;
      const pr = Math.min(Math.max(pay * Math.pow(1 + infl, months) - it, 0.01), b);
      interest += it; bal = b - pr; months++;
    }
    return { interest, months };
  };

  const baseline = keepTerm(st.balance);
  const amount = Math.min(lump, st.balance);
  const after = st.balance - amount;
  const shorter = keepPayment(after);
  const lower = keepTerm(after);
  return {
    amount: Math.round(amount),
    shorten: {
      monthsSaved: Math.max(0, st.monthsLeft - shorter.months),
      interestSaved: Math.round(Math.max(0, baseline.interest - shorter.interest)),
    },
    lower: {
      newPayment: Math.round(lower.firstPayment),
      paymentDrop: Math.round(Math.max(0, st.nextPayment - lower.firstPayment)),
      interestSaved: Math.round(Math.max(0, baseline.interest - lower.interest)),
    },
  };
}

export function isoToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
