import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';
import { computeStreak } from '../src/modules/progress.js';
import { dayKey, addDays } from '../src/day.js';

const d = (day, units = 10, goal = 10) => ({ day, units, goal });

describe('computeStreak', () => {
  test('brak danych', () => {
    assert.deepEqual(computeStreak([], '2026-12-02'), { streak: 0, best: 0 });
  });
  test('seria z dziurą: liczy się tylko ostatni ciąg, best to najdłuższy', () => {
    const days = ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'].map((x) => d(x));
    assert.deepEqual(computeStreak(days, '2026-12-02'), { streak: 4, best: 4 });
    assert.deepEqual(computeStreak(days.slice(0, 5), '2026-12-02'), { streak: 0, best: 3 });
  });
  test('dziś niezaliczony, wczoraj tak: seria nie ginie', () => {
    const days = [d('2026-11-30'), d('2026-12-01'), d('2026-12-02', 3)];
    assert.deepEqual(computeStreak(days, '2026-12-02'), { streak: 2, best: 2 });
  });
  test('wczoraj niezaliczony i dziś też: seria 0', () => {
    assert.equal(computeStreak([d('2026-11-30'), d('2026-12-01', 9)], '2026-12-02').streak, 0);
  });
  test('zmiana celu: dzień oceniany wg własnej migawki celu', () => {
    // 5 jednostek przy celu 5 = zaliczony, mimo że dziś cel to 20
    const days = [d('2026-12-01', 5, 5), d('2026-12-02', 5, 20)];
    assert.deepEqual(computeStreak(days, '2026-12-02'), { streak: 1, best: 1 });
  });
  test('granica miesiąca, roku i lutego w roku przestępnym', () => {
    assert.equal(computeStreak([d('2026-12-30'), d('2026-12-31'), d('2027-01-01')], '2027-01-01').streak, 3);
    assert.equal(computeStreak([d('2028-02-28'), d('2028-02-29'), d('2028-03-01')], '2028-03-01').streak, 3);
    assert.equal(computeStreak([d('2027-02-28'), d('2027-03-01')], '2027-03-01').streak, 2);
  });
});

describe('API postępu', () => {
  let server, base, dataDir;
  before(async () => {
    dataDir = mkdtempSync(path.join(tmpdir(), 'efd-progress-'));
    server = createServer({ dataDir });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    await new Promise((r) => server.close(r));
    rmSync(dataDir, { recursive: true, force: true });
  });
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };

  test('pusty start: cel 10, zera, 7 dni kończąc na dziś', async () => {
    const { status, data } = await call('GET', '/api/progress');
    assert.equal(status, 200);
    assert.deepEqual(data.today, { day: dayKey(), units: 0, goal: 10, reached: false });
    assert.equal(data.streak, 0);
    assert.equal(data.total, 0);
    assert.equal(data.last7.length, 7);
    assert.equal(data.last7[6].day, dayKey());
    assert.deepEqual(data.byKind, { flashcard: 0, interview: 0, work: 0, cv: 0 });
  });

  test('aktywność sumuje się, a cel zalicza dzień i serię', async () => {
    let r = await call('POST', '/api/activity', { kind: 'flashcard', units: 4 });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { today: { day: dayKey(), units: 4, goal: 10, reached: false }, streak: 0 });
    await call('POST', '/api/activity', { kind: 'flashcard', units: 3 });
    r = await call('POST', '/api/activity', { kind: 'cv', units: 3 });
    assert.equal(r.data.today.units, 10);
    assert.equal(r.data.today.reached, true);
    assert.equal(r.data.streak, 1);

    const { data } = await call('GET', '/api/progress');
    assert.equal(data.byKind.flashcard, 7);
    assert.equal(data.byKind.cv, 3);
    assert.equal(data.total, 10);
    assert.equal(data.best, 1);
    assert.deepEqual(data.last7[6], { day: dayKey(), units: 10, reached: true });
  });

  test('historia: wczorajsze dni z migawką celu liczą się do serii', async () => {
    const day = addDays(dayKey(), -1); // na datach, nie na milisekundach (zmiana czasu ma 23 i 25 godzin)
    server.db.prepare('INSERT INTO activity_log (day, kind, units) VALUES (?, ?, ?)').run(day, 'work', 5);
    server.db.prepare('INSERT INTO day_goal (day, goal) VALUES (?, ?)').run(day, 5);
    const { data } = await call('GET', '/api/progress');
    assert.equal(data.streak, 2);
    assert.equal(data.last7[5].reached, true);
  });

  test('zmiana celu po zaliczeniu dnia: dzisiejsze zaliczenie zostaje, nowy cel działa od jutra', async () => {
    const r = await call('PUT', '/api/settings/goal', { goal: 20 });
    assert.deepEqual(r, { status: 200, data: { goal: 20 } });
    let { data } = await call('GET', '/api/progress');
    assert.deepEqual(data.today, { day: dayKey(), units: 10, goal: 10, reached: true });
    assert.equal(data.goal, 20);
    assert.equal(data.streak, 2);
    assert.equal(data.last7[5].reached, true);
    // dalsza aktywność dziś też nie zmienia migawki
    ({ data } = await call('POST', '/api/activity', { kind: 'work', units: 1 }));
    assert.deepEqual(data.today, { day: dayKey(), units: 11, goal: 10, reached: true });
    await call('PUT', '/api/settings/goal', { goal: 10 });
  });

  test('zmiana celu przed zaliczeniem dnia: dziś się przelicza, historia zostaje', async () => {
    server.db.prepare('DELETE FROM activity_log WHERE day = ?').run(dayKey());
    server.db.prepare('DELETE FROM day_goal WHERE day = ?').run(dayKey());
    await call('PUT', '/api/settings/goal', { goal: 20 });
    await call('POST', '/api/activity', { kind: 'flashcard', units: 3 });
    let { data } = await call('GET', '/api/progress');
    assert.deepEqual(data.today, { day: dayKey(), units: 3, goal: 20, reached: false });
    assert.equal(data.streak, 1); // dziś niezaliczony -> liczymy od wczoraj (cel wczoraj = 5, zaliczony)
    await call('PUT', '/api/settings/goal', { goal: 5 });
    ({ data } = await call('GET', '/api/progress'));
    assert.deepEqual(data.today, { day: dayKey(), units: 3, goal: 5, reached: false });
    ({ data } = await call('POST', '/api/activity', { kind: 'flashcard', units: 2 }));
    assert.equal(data.today.reached, true);
    assert.equal(data.streak, 2);
    await call('PUT', '/api/settings/goal', { goal: 50 }); // zaliczone, więc zostaje cel 5
    ({ data } = await call('GET', '/api/progress'));
    assert.deepEqual(data.today, { day: dayKey(), units: 5, goal: 5, reached: true });
    assert.equal(data.goal, 50);
    await call('PUT', '/api/settings/goal', { goal: 10 });
    server.db.prepare('UPDATE activity_log SET units = 10 WHERE day = ?').run(dayKey());
    server.db.prepare('UPDATE day_goal SET goal = 10 WHERE day = ?').run(dayKey());
  });

  test('błędne dane -> 400 z komunikatem po polsku', async () => {
    const bads = [
      ['POST', '/api/activity', { kind: 'x', units: 1 }],
      ['POST', '/api/activity', { kind: 'cv', units: 0 }],
      ['POST', '/api/activity', { kind: 'cv', units: 101 }],
      ['POST', '/api/activity', { kind: 'cv', units: 1.5 }],
      ['POST', '/api/activity', { kind: 'cv', units: '3' }],
      ['POST', '/api/activity', {}],
      ['POST', '/api/activity', undefined],
      ['PUT', '/api/settings/goal', { goal: 0 }],
      ['PUT', '/api/settings/goal', { goal: 201 }],
      ['PUT', '/api/settings/goal', { goal: 'dużo' }],
      ['PUT', '/api/settings/goal', undefined],
    ];
    for (const [m, u, b] of bads) {
      const r = await call(m, u, b);
      assert.equal(r.status, 400, `${m} ${u} ${JSON.stringify(b)}`);
      assert.match(r.data.error, /[a-ząćęłńóśźż]{4,}/i);
    }
    assert.equal((await call('GET', '/api/progress')).data.today.units, 10); // nic się nie zapisało
  });
});
