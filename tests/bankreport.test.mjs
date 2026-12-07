// Bank balance report parser — synthetic fixture with the Leumi Mortgages layout (fake numbers).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBankReport, matchTracks } from '../js/bankreport.js';
import { trackStatus } from '../js/mortgage.js';

const COLS = { 1: 600, 2: 460, 3: 325, total: 62 };
function page(loanNo, asOf, subs, totals = {}) {
  const it = (s, x, y, w = s.length * 4) => ({ s, x, y, w });
  const items = [
    it('לאומי למשכנתאות', 728, 564),
    it('הנדון: פירוט יתרות ועמלות פירעון מוקדם בהלוואה', 657, 538, 160), it(loanNo, 569, 538, 70), it('ליום:', 549, 538), it(asOf, 493, 538, 40),
    it('מספר משנה', 781, 521, 36), it('משנה', 627, 521, 20), it('1', 617, 521, 5), it('משנה', 485, 521, 20), it('2', 478, 521, 5),
    it('משנה', 352, 521, 20), it('3', 342, 521, 5), it('משנה', 222, 521, 20), it('סה"כ להלוואה', 63, 521, 50),
  ];
  const rows = [
    ['סכום מתן', 498, 'amount'], ['תאריך מתן', 486, 'loanDate'], ['מועד תשלום ראשון', 474, 'first'], ['סוג הלוואה', 463, 'type'],
    ['תאריך סיום', 451, 'end'], ['גובה החזר חודשי', 439, 'payment'], ['ריבית שנתית להלוואה', 427, 'rate'], ['שיטת פירעון ההלוואה', 415, 'method'],
    ['בסיס הצמדה', 404, 'linkage'], ['סוג ריבית', 368, 'rateType'], ['הבסיס ושיעור התוספת/הפחתה מהבסיס', 309, 'base'], ['מועד שינוי הריבית הקרוב:', 278, 'next'],
    ['סה"כ עמלות פירעון מוקדם', 138, 'fees'], ['1. יתרת קרן', 108, 'principal'], ['2. שיערוך קרן )הצמדה(', 96, 'idx'], ['3. ריבית לסילוק', 84, 'accrued'], ['סה"כ יתרה לסילוק', 37, 'payoff'],
  ];
  for (const [label, y, key] of rows) {
    items.push(it(label, 700, y, 80));
    subs.forEach((s, i) => { if (s[key] != null) items.push(it(String(s[key]), COLS[i + 1] - 12, y - 1, 45)); });
    if (totals[key] != null) items.push(it(String(totals[key]), COLS.total - 5, y, 45));
  }
  return items;
}

const A = { amount: '100,000.00', loanDate: '10/01/2024', first: '01/03/2024', type: 'זכאות', end: '01/02/2054', payment: '400.00', rate: '3.00%', method: 'שפיצר',
  linkage: '100% הצמדה למדד', rateType: 'קבועה', principal: '96,000.00', idx: '2,500.00', accrued: '100.00', payoff: '98,600.00' };
const B = { amount: '300,000.00', loanDate: '10/01/2024', first: '01/03/2024', type: 'פרטית בתנאי משלימה', end: '01/02/2049', payment: '1,800.00', rate: '5.00%', method: 'שפיצר',
  rateType: 'משתנה', base: 'עוגן+0.50%', next: '01/09/2028', fees: '900.00', principal: '290,000.00', accrued: '500.00', payoff: '290,500.00' };
const C = { ...B, amount: '50,000.00', rateType: 'קבועה', base: undefined, next: undefined, fees: '100.00', principal: '48,000.00', accrued: '80.00', payoff: '48,080.00' };

test('parses a Leumi balance report (two loans, 3 sub-loans)', () => {
  const pages = [
    [{ s: 'שאלות ותשובות', x: 400, y: 800, w: 50 }],
    page('99-1111111-01-11', '05/06/2026', [A], { payoff: '98,600.00' }),
    page('99-1111111-02-22', '05/06/2026', [B, C], { payoff: '338,580.00', fees: '1,060.00' }),
  ];
  const r = parseBankReport(pages);
  assert.equal(r.asOf, '2026-06-05');
  assert.equal(r.rows.length, 3);
  const [a, b, c] = r.rows;
  assert.deepEqual(a.track, { name: 'זכאות · ק"צ', kind: 'fixedLinked', linked: true, method: 'spitzer', amount: 100000, rate: 3, months: 360, startDate: '2024-02-01', bankRef: '01-11/1' });
  assert.equal(a.balance, 98500);               // principal + indexation
  assert.equal(a.payoff, 98600);
  assert.equal(b.track.kind, 'variable');
  assert.equal(b.track.months, 300);
  assert.equal(b.nextRateChange, '2028-09-01');
  assert.equal(b.track.name, 'משלימה · משתנה');
  assert.equal(c.track.kind, 'fixed');
  assert.equal(c.track.bankRef, '02-22/2');
  assert.equal(r.totals.balance, 98500 + 290000 + 48000);
  assert.equal(r.totals.fees, 1060);
});

test('non-report PDFs return null', () => {
  assert.equal(parseBankReport([[{ s: 'דף הסבר - עמלות פרעון מוקדם', x: 400, y: 700, w: 100 }]]), null);
});

test('matching: bankRef first, then same original amount', () => {
  const r = parseBankReport([page('99-1111111-02-22', '05/06/2026', [B, C])]);
  const tracks = [
    { id: 'x', amount: 50000 },                         // same amount as C
    { id: 'y', amount: 999, bankRef: '02-22/1' },       // already linked to B
    { id: 'z', amount: 123456 },
  ];
  assert.deepEqual(matchTracks(r.rows, tracks), ['y', 'x']);
});

test('a track built from a report reproduces the bank balance', () => {
  // 300,000 @ 5% for 300 payments, 28 payments made (Mar 2024 – Jun 2026) → engine vs. the anchored figure
  const r = parseBankReport([page('99-1111111-02-22', '05/06/2026', [B])]);
  const t = { ...r.rows[0].track, anchors: [] };
  const est = trackStatus(t, '2026-06-05');
  assert.equal(est.monthsLeft, 300 - 28);
  const anchored = trackStatus({ ...t, anchors: [{ date: '2026-06-05', balance: 290000 }] }, '2026-06-05');
  assert.equal(anchored.balance, 290000);
  assert.ok(anchored.reported);
});
