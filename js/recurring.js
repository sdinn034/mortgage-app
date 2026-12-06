/* ============================================================
   Recurring transactions — pure logic.
   A rule = { id, type, category, amount, description, day (1-28),
              startMonth 'YYYY-MM', endMonth? 'YYYY-MM', active, skipped: ['YYYY-MM'] }
   Each month the rule produces ONE transaction with a deterministic id
   `r_<ruleId>_<YYYY-MM>`, so running the generator on several devices
   (or many times) can never create duplicates.
   ============================================================ */

export const MAX_BACKFILL_MONTHS = 36;

export const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function nextYm(s) {
  const [y, m] = s.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function genId(ruleId, month) { return `r_${ruleId}_${month}`; }

/** Clamp the day to the month's length (31 → 30 in April, 28/29 in Feb). */
export function dateFor(month, day) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${month}-${String(Math.min(Math.max(1, day || 1), last)).padStart(2, '0')}`;
}

/**
 * Which transactions are due and missing.
 * @param rules        recurring rules
 * @param existingIds  Set of transaction ids already stored
 * @param legacyKeys   Set of `type|category|amount|YYYY-MM` from older (pre-v2) recurring entries
 * @param today        Date
 */
export function dueTransactions(rules, existingIds, legacyKeys, today = new Date()) {
  const out = [];
  const cur = ym(today);
  const minMonth = ym(new Date(today.getFullYear(), today.getMonth() - MAX_BACKFILL_MONTHS + 1, 1));
  for (const r of rules || []) {
    if (!r || r.active === false || !r.startMonth || !(Number(r.amount) > 0)) continue;
    let m = r.startMonth < minMonth ? minMonth : r.startMonth;
    const skipped = new Set(r.skipped || []);
    for (let guard = 0; m <= cur && guard < 400; guard++, m = nextYm(m)) {
      if (r.endMonth && m > r.endMonth) break;
      const date = dateFor(m, Number(r.day) || 1);
      if (m === cur && Number(date.slice(8)) > today.getDate()) break; // not yet due this month
      const id = genId(r.id, m);
      if (existingIds.has(id) || skipped.has(m)) continue;
      if (legacyKeys && legacyKeys.has(`${r.type}|${r.category}|${Number(r.amount)}|${m}`)) continue;
      out.push({
        id,
        data: {
          date, type: r.type, category: r.category, amount: Number(r.amount),
          description: r.description || '', recurringId: r.id,
        },
      });
    }
  }
  return out;
}

/**
 * Build rules from old-style transactions that only carried `recurring: true`.
 * One rule per (type, category, amount, description); it starts the month after
 * the newest existing copy, so nothing that already exists is duplicated.
 */
export function rulesFromLegacy(transactions) {
  const groups = new Map();
  for (const t of transactions || []) {
    if (!t.recurring || t.recurringId || !t.date) continue;
    const key = [t.type, t.category, Number(t.amount), t.description || ''].join('|');
    const g = groups.get(key);
    if (!g || t.date > g.date) groups.set(key, t);
  }
  return [...groups.values()].map(t => ({
    type: t.type,
    category: t.category,
    amount: Number(t.amount),
    description: t.description || '',
    day: Number(t.date.slice(8, 10)) || 1,
    startMonth: nextYm(t.date.slice(0, 7)),
    active: true,
    skipped: [],
  }));
}

export function legacyKeySet(transactions) {
  const s = new Set();
  for (const t of transactions || []) {
    if (t.recurring && !t.recurringId && t.date) s.add(`${t.type}|${t.category}|${Number(t.amount)}|${t.date.slice(0, 7)}`);
  }
  return s;
}
