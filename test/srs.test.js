import { test } from 'node:test';
import assert from 'node:assert/strict';
import { review, previewIntervals, newState, addDays, todayStr, MIN_EASE, MAX_EASE, MAX_INTERVAL } from '../src/srs.js';

const D = '2026-12-02';
const run = (grades, state = newState()) => grades.reduce((s, g) => review(s, g, D), state);

test('kolejne "good": 1, 3, a potem interwał * ease - odstępy rosną', () => {
  const s1 = run(['good']);
  const s2 = run(['good', 'good']);
  const s3 = run(['good', 'good', 'good']);
  const s4 = run(['good', 'good', 'good', 'good']);
  assert.deepEqual([s1, s2, s3, s4].map((s) => s.interval_days), [1, 3, 8, 20]); // 3*2.5=7.5->8, 8*2.5=20
  assert.equal(s3.due_day, '2026-12-10');
  assert.equal(s3.ease, 2.5);
});

test('"again" zeruje: interwał 0, wraca dziś, lapses+1, ease -0.2; potem znowu 1 dzień', () => {
  const s = run(['good', 'good', 'good', 'again']);
  assert.equal(s.interval_days, 0);
  assert.equal(s.due_day, D);
  assert.equal(s.lapses, 1);
  assert.equal(s.ease, 2.3);
  assert.equal(review(s, 'good', D).interval_days, 1);
});

test('"hard": interwał x1.2 (min 1 dzień), ease -0.15', () => {
  const fresh = review(newState(), 'hard', D);
  assert.equal(fresh.interval_days, 1);
  assert.equal(fresh.ease, 2.35);
  assert.equal(review({ ...newState(), reps: 5, interval_days: 10 }, 'hard', D).interval_days, 12);
  assert.equal(review({ ...newState(), reps: 5, interval_days: 11 }, 'hard', D).interval_days, 14); // 13.2 -> w górę
});

test('"easy": jak good x1.3 w górę, ease +0.15', () => {
  assert.equal(review(newState(), 'easy', D).interval_days, 2);
  const s = review({ ...newState(), reps: 3, interval_days: 8 }, 'easy', D);
  assert.equal(s.interval_days, 26); // 8*2.5=20, *1.3=26
  assert.equal(s.ease, 2.65);
});

test('granice ease: nie spada poniżej 1.3 i nie rośnie ponad 3.0', () => {
  let s = newState();
  for (let i = 0; i < 20; i++) s = review(s, 'again', D);
  assert.equal(s.ease, MIN_EASE);
  assert.equal(s.lapses, 20);
  s = newState();
  for (let i = 0; i < 20; i++) s = review(s, 'easy', D);
  assert.equal(s.ease, MAX_EASE);
  assert.equal(s.interval_days, MAX_INTERVAL); // odstęp też ma sufit
  s = { ...newState(), ease: MIN_EASE, reps: 4, interval_days: 10 };
  assert.equal(review(s, 'hard', D).ease, MIN_EASE);
});

test('previewIntervals: podgląd dla 4 ocen zgodny z review', () => {
  assert.deepEqual(previewIntervals(newState()), { again: 0, hard: 1, good: 1, easy: 2 });
  const s = { ...newState(), reps: 2, interval_days: 3 };
  const p = previewIntervals(s);
  for (const g of Object.keys(p)) assert.equal(p[g], review(s, g, D).interval_days);
});

test('termin przechodzi przez koniec miesiąca, roku i rok przestępny', () => {
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(review({ ...newState(), reps: 2, interval_days: 3 }, 'good', '2026-01-30').due_day, '2026-02-07'); // 3*2.5=8 dni
});

test('todayStr: format YYYY-MM-DD w strefie czasowej, nie w UTC', () => {
  const d = new Date('2026-12-01T23:30:00Z'); // w Warszawie już 2 grudnia
  assert.equal(todayStr(d, 'Europe/Warsaw'), '2026-12-02');
  assert.equal(todayStr(d, 'UTC'), '2026-12-01');
});

test('zła ocena rzuca błąd', () => {
  assert.throws(() => review(newState(), 'super', D), /Zła ocena/);
});
