import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dayKey, addDays } from '../src/day.js';

const W = 'Europe/Warsaw';
const at = (iso) => dayKey(new Date(iso), W);

test('dayKey: północ w Warszawie, nie w UTC', () => {
  assert.equal(at('2026-12-01T22:59:59Z'), '2026-12-01'); // 23:59:59 CET
  assert.equal(at('2026-12-01T23:00:00Z'), '2026-12-02'); // 00:00:00 CET
  assert.equal(dayKey(new Date('2026-12-01T23:30:00Z'), 'UTC'), '2026-12-01');
});

test('dayKey: zmiana czasu 25.10.2026 (jesień, doba ma 25 godzin)', () => {
  assert.equal(at('2026-10-24T21:59:59Z'), '2026-10-24'); // 23:59:59 CEST
  assert.equal(at('2026-10-24T22:00:00Z'), '2026-10-25'); // 00:00 CEST
  assert.equal(at('2026-10-25T22:59:59Z'), '2026-10-25'); // 23:59:59 CET, doba po 25 h
  assert.equal(at('2026-10-25T23:00:00Z'), '2026-10-26');
});

test('dayKey: zmiana czasu 28.03.2027 (wiosna, doba ma 23 godziny)', () => {
  assert.equal(at('2027-03-27T22:59:59Z'), '2027-03-27'); // 23:59:59 CET
  assert.equal(at('2027-03-27T23:00:00Z'), '2027-03-28');
  assert.equal(at('2027-03-28T21:59:59Z'), '2027-03-28'); // 23:59:59 CEST
  assert.equal(at('2027-03-28T22:00:00Z'), '2027-03-29');
});

test('dayKey: 31.12 -> 1.01', () => {
  assert.equal(at('2026-12-31T22:59:59Z'), '2026-12-31');
  assert.equal(at('2026-12-31T23:00:00Z'), '2027-01-01');
});

test('addDays: koniec miesiąca, roku, rok przestępny i zmiana czasu', () => {
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(addDays('2026-10-25', 1), '2026-10-26');
  assert.equal(addDays('2027-03-28', -1), '2027-03-27');
});

test('APP_TZ: poprawna strefa działa, niepoprawna daje ostrzeżenie i Europe/Warsaw, TZ jest ignorowane', () => {
  const script = "import('./src/day.js').then(m => console.log(m.APP_TZ, m.dayKey(new Date('2026-12-01T23:30:00Z'))))";
  const run = (env) => {
    const r = execFileSync(process.execPath, ['--input-type=commonjs', '-e', script], {
      cwd: new URL('..', import.meta.url), env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    return r.trim();
  };
  assert.equal(run({}), `${W} 2026-12-02`);
  assert.equal(run({ APP_TZ: 'UTC' }), 'UTC 2026-12-01');
  assert.equal(run({ TZ: 'UTC' }), `${W} 2026-12-02`);
  assert.equal(run({ APP_TZ: 'Nie/Ma_Takiej' }), `${W} 2026-12-02`);
});
