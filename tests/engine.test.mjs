// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackStatus, loanStatus, monthsBetween, simulatePrepayment, balanceProjection } from '../js/mortgage.js';
import { dueTransactions, rulesFromLegacy, legacyKeySet, dateFor } from '../js/recurring.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('monthsBetween counts due payments', () => {
  assert.equal(monthsBetween('2020-01-15', '2020-02-14'), 0);
  assert.equal(monthsBetween('2020-01-15', '2020-02-15'), 1);
  assert.equal(monthsBetween('2020-01-15', '2021-01-20'), 12);
  assert.equal(monthsBetween('2021-01-15', '2020-01-20'), 0);
});

test('Spitzer: 1,000,000 @ 5% / 30y — known payment 5,368', () => {
  const t = { amount: 1_000_000, rate: 5, months: 360, startDate: '2020-01-01', kind: 'fixed' };
  const s0 = trackStatus(t, '2020-01-01');
  near(s0.nextPayment, 5368, 1, 'payment');
  assert.equal(s0.balance, 1_000_000);
  const s12 = trackStatus(t, '2021-01-01');
  near(s12.balance, 985_245, 5, 'balance after 12 months'); // standard amortization table
  const end = trackStatus(t, '2050-01-01');
  assert.equal(end.balance, 0);
  assert.equal(end.monthsLeft, 0);
});

test('Equal principal: principal part constant, payment decreasing', () => {
  const t = { amount: 120_000, rate: 6, months: 120, startDate: '2020-01-01', method: 'equal', kind: 'fixed' };
  const s0 = trackStatus(t, '2020-01-01');
  near(s0.nextPayment, 1000 + 600, 1, 'first payment');
  const s60 = trackStatus(t, '2025-01-01');
  near(s60.balance, 60_000, 1, 'half paid');
  near(s60.nextPayment, 1000 + 300, 1, 'payment at half: principal stays 1000');
});

test('Zero-rate track', () => {
  const t = { amount: 12_000, rate: 0, months: 12, startDate: '2020-01-01', kind: 'other' };
  assert.equal(trackStatus(t, '2020-01-01').nextPayment, 1000);
  assert.equal(trackStatus(t, '2020-07-01').balance, 6000);
});

test('CPI-linked track grows with inflation', () => {
  const base = { amount: 500_000, rate: 3, months: 300, startDate: '2020-01-01' };
  const plain = trackStatus({ ...base, kind: 'fixed' }, '2025-01-01', { inflation: 3 });
  const linked = trackStatus({ ...base, kind: 'fixedLinked' }, '2025-01-01', { inflation: 3 });
  assert.ok(linked.balance > plain.balance * 1.1, 'linked balance higher');
  assert.ok(linked.futureIndexation > 0);
  assert.equal(plain.futureIndexation, 0);
});

test('Anchor (bank report) overrides projection', () => {
  const t = { amount: 1_000_000, rate: 5, months: 360, startDate: '2020-01-01', kind: 'fixed',
              anchors: [{ date: '2023-01-01', balance: 900_000 }] };
  const s = trackStatus(t, '2023-01-01');
  assert.equal(s.balance, 900_000);
  assert.equal(s.monthsLeft, 360 - 36);
  assert.ok(s.anchored);
  const before = trackStatus(t, '2022-06-01');
  assert.ok(!before.anchored, 'anchor in the future is ignored');
});

test('loanStatus sums tracks and ignores invalid ones', () => {
  const tracks = [
    { amount: 400_000, rate: 5, months: 300, startDate: '2022-01-01', kind: 'prime' },
    { amount: 300_000, rate: 4, months: 240, startDate: '2022-01-01', kind: 'fixed' },
    { amount: 0, rate: 4, months: 0, startDate: '' },
  ];
  const l = loanStatus(tracks, '2022-01-01');
  assert.equal(l.tracks.length, 2);
  assert.equal(l.balance, 700_000);
  assert.equal(l.paidPct, 0);
  assert.equal(loanStatus([], '2022-01-01'), null);
});

test('Prepayment saves interest; shorten saves more than lower', () => {
  const t = { amount: 1_000_000, rate: 5, months: 360, startDate: '2020-01-01', kind: 'fixed' };
  const sim = simulatePrepayment(t, 100_000, '2020-01-01');
  assert.ok(sim.shorten.monthsSaved > 50, 'months saved: ' + sim.shorten.monthsSaved);
  assert.ok(sim.shorten.interestSaved > sim.lower.interestSaved);
  near(sim.lower.newPayment, 5368 * 0.9, 2, 'lower payment');
  assert.equal(simulatePrepayment(t, 0, '2020-01-01'), null);
});

test('Projection ends at zero', () => {
  const pts = balanceProjection([{ amount: 100_000, rate: 4, months: 60, startDate: '2020-01-01', kind: 'fixed' }], '2020-01-01');
  assert.equal(pts[0].balance, 100_000);
  assert.equal(pts[pts.length - 1].balance, 0);
});

/* ---------- recurring ---------- */

const rule = { id: 'A', type: 'expense', category: 'משכנתא', amount: 5000, day: 10, startMonth: '2026-09', active: true };

test('recurring: generates each month up to today, deterministic ids', () => {
  const due = dueTransactions([rule], new Set(), null, new Date(2026, 11, 6)); // Dec 6
  assert.deepEqual(due.map(d => d.id), ['r_A_2026-09', 'r_A_2026-10', 'r_A_2026-11']); // Dec 10 not yet due
  assert.equal(due[0].data.date, '2026-09-10');
  const due2 = dueTransactions([rule], new Set(due.map(d => d.id)), null, new Date(2026, 11, 10));
  assert.deepEqual(due2.map(d => d.id), ['r_A_2026-12']);
});

test('recurring: skipped / inactive / ended rules', () => {
  const today = new Date(2026, 11, 20);
  assert.equal(dueTransactions([{ ...rule, active: false }], new Set(), null, today).length, 0);
  assert.equal(dueTransactions([{ ...rule, skipped: ['2026-10'] }], new Set(), null, today).length, 3);
  assert.equal(dueTransactions([{ ...rule, endMonth: '2026-10' }], new Set(), null, today).length, 2);
});

test('recurring: day 31 clamps to month length', () => {
  assert.equal(dateFor('2026-02', 31), '2026-02-28');
  assert.equal(dateFor('2028-02', 31), '2028-02-29');
  assert.equal(dateFor('2026-04', 31), '2026-04-30');
});

test('recurring: migration from old "recurring: true" entries', () => {
  const old = [
    { id: 'x1', date: '2026-07-01', type: 'expense', category: 'משכנתא', amount: 5000, recurring: true },
    { id: 'x2', date: '2026-08-01', type: 'expense', category: 'משכנתא', amount: 5000, recurring: true },
    { id: 'x3', date: '2026-08-05', type: 'income', category: 'משכורת', amount: 9000, recurring: true },
    { id: 'x4', date: '2026-08-05', type: 'expense', category: 'חשמל', amount: 300 },
  ];
  const rules = rulesFromLegacy(old).map((r, i) => ({ ...r, id: 'R' + i }));
  assert.equal(rules.length, 2);
  const mort = rules.find(r => r.category === 'משכנתא');
  assert.equal(mort.startMonth, '2026-09');
  const due = dueTransactions(rules, new Set(old.map(o => o.id)), legacyKeySet(old), new Date(2026, 11, 6));
  assert.deepEqual(due.filter(d => d.data.category === 'משכנתא').map(d => d.data.date), ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01']);
});
