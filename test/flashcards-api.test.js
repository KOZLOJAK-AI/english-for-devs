import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayKey as todayStr, addDays } from '../src/day.js';

// CONTENT_DIR ustawiamy przed startem serwera; każdy plik testowy działa w osobnym procesie.
process.env.CONTENT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'content');
const { createServer } = await import('../src/server.js');

let server, base, dataDir;
const get = async (p) => (await fetch(base + p)).json();
const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const reset = () => server.db.exec('DELETE FROM card_state');

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'efd-fc-'));
  server = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dataDir, { recursive: true, force: true });
});

test('kategorie: liczby na starcie, pusta kategoria ma total 0', async () => {
  reset();
  const cats = await get('/api/flashcards/categories');
  const by = Object.fromEntries(cats.map((c) => [c.id, c]));
  assert.deepEqual(Object.keys(by).sort(), ['interview', 'meetings', 'standup']);
  assert.deepEqual([by.standup.total, by.standup.new, by.standup.due, by.standup.learned], [12, 10, 0, 0]);
  assert.equal(by.interview.total, 0);
  assert.equal(by.standup.title_pl, 'Standup');
});

test('sesja na świeżej bazie: max 10 nowych, każda karta z previews i isNew', async () => {
  reset();
  const { cards } = await get('/api/flashcards/session?category=all&limit=20');
  assert.equal(cards.length, 10);
  assert.ok(cards.every((c) => c.isNew && c.previews.good === 1 && c.term && c.meaning_pl && c.example));
  assert.equal(cards[0].id, 'meetings-001'); // pliki alfabetycznie, w pliku w kolejności
  const small = await get('/api/flashcards/session?category=meetings&limit=2');
  assert.equal(small.cards.length, 2);
  assert.equal((await get('/api/flashcards/session?category=interview')).cards.length, 0);
});

test('limit 10 nowych dziennie liczy karty wprowadzone dziś', async () => {
  reset();
  for (let i = 1; i <= 10; i++) {
    const r = await post('/api/flashcards/review', { cardId: `standup-${String(i).padStart(3, '0')}`, grade: 'good' });
    assert.equal(r.status, 200);
  }
  assert.equal((await get('/api/flashcards/session?category=all')).cards.length, 0); // 10 nowych już było, reszta jutro
  const cats = await get('/api/flashcards/categories');
  const standup = cats.find((c) => c.id === 'standup');
  assert.equal(standup.new, 0); // 2 karty czekają, ale dzisiejszy limit jest wyczerpany
  assert.equal(standup.total - 10, 2);
  assert.ok(cats.every((c) => c.new === 0 && c.new_left === 0));
});

test('review zapisuje stan, zwraca interwał i dzień; zaległe idą przed nowymi, najstarsze pierwsze', async () => {
  reset();
  const r = await (await post('/api/flashcards/review', { cardId: 'meetings-001', grade: 'good' })).json();
  assert.equal(r.ok, true);
  assert.equal(r.interval_days, 1);
  assert.equal(r.due_day, addDays(todayStr(), 1));
  assert.deepEqual(r.previews, { again: 0, hard: 2, good: 3, easy: 4 });
  const today = todayStr();
  const ins = server.db.prepare('INSERT INTO card_state (card_id, reps, interval_days, ease, due_day, lapses, last_reviewed, first_seen) VALUES (?, 2, 3, 2.5, ?, 0, ?, ?)');
  ins.run('standup-005', addDays(today, -1), addDays(today, -4), addDays(today, -4));
  ins.run('standup-006', addDays(today, -3), addDays(today, -6), addDays(today, -6));
  ins.run('standup-007', addDays(today, 2), addDays(today, -1), addDays(today, -1)); // jeszcze nie na dziś
  const { cards } = await get('/api/flashcards/session?category=standup&limit=5');
  assert.deepEqual(cards.slice(0, 2).map((c) => c.id), ['standup-006', 'standup-005']);
  assert.equal(cards[0].isNew, false);
  assert.ok(cards.slice(2).every((c) => c.isNew));
  assert.equal(cards.length, 5);
  assert.ok(!cards.some((c) => c.id === 'standup-007'));
});

test('"again" wraca dziś, a ponowna ocena liczy od nowego stanu', async () => {
  reset();
  const a = await (await post('/api/flashcards/review', { cardId: 'standup-001', grade: 'again' })).json();
  assert.equal(a.interval_days, 0);
  assert.equal(a.due_day, todayStr());
  const { cards } = await get('/api/flashcards/session?category=standup&limit=3');
  assert.equal(cards[0].id, 'standup-001');
  assert.equal(cards[0].isNew, false);
  const b = await (await post('/api/flashcards/review', { cardId: 'standup-001', grade: 'good' })).json();
  assert.equal(b.interval_days, 1);
});

test('stats i kategorie: widziane, opanowane (>= 21 dni), do powtórki, dziś', async () => {
  reset();
  const today = todayStr();
  const ins = server.db.prepare('INSERT INTO card_state (card_id, reps, interval_days, ease, due_day, lapses, last_reviewed, first_seen) VALUES (?, 5, ?, 2.5, ?, 0, ?, ?)');
  ins.run('standup-001', 30, addDays(today, 10), addDays(today, -20), addDays(today, -90));
  ins.run('standup-002', 3, today, addDays(today, -3), addDays(today, -9));
  ins.run('removed-999', 3, today, today, addDays(today, -1)); // karta, której nie ma już w treściach - ignorowana
  await post('/api/flashcards/review', { cardId: 'meetings-001', grade: 'easy' });
  assert.deepEqual(await get('/api/flashcards/stats'), { total: 15, seen: 3, learned: 1, dueToday: 1, reviewedToday: 1 });
  const st = (await get('/api/flashcards/categories')).find((c) => c.id === 'standup');
  assert.deepEqual([st.new, st.due, st.learned], [9, 1, 1]); // 10 nowych, ale dziś wprowadzono już 1 (limit 10)
});

test('walidacja: zła ocena 400, nieznana karta 404, brak body 400, nieznana kategoria 404 - po polsku', async () => {
  reset();
  const bad = await post('/api/flashcards/review', { cardId: 'standup-001', grade: 'super' });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /ocena/);
  const nf = await post('/api/flashcards/review', { cardId: 'nie-ma-001', grade: 'good' });
  assert.equal(nf.status, 404);
  assert.match((await nf.json()).error, /fiszki/);
  assert.equal((await fetch(`${base}/api/flashcards/review`, { method: 'POST' })).status, 400);
  assert.equal((await fetch(`${base}/api/flashcards/session?category=zzz`)).status, 404);
  assert.equal((await get('/api/flashcards/stats')).seen, 0); // nic się nie zapisało
});

test('brak katalogu z fiszkami: puste listy, bez błędu', async () => {
  const saved = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = path.join(dataDir, 'nie-ma-takiego-katalogu');
  try {
    assert.deepEqual(await get('/api/flashcards/categories'), []);
    assert.equal((await get('/api/flashcards/stats')).total, 0);
    assert.deepEqual((await get('/api/flashcards/session?category=all')).cards, []);
  } finally {
    process.env.CONTENT_DIR = saved;
  }
});

test('karty bez "example" lub "meaning_pl" są pomijane (z ostrzeżeniem), reszta działa', async () => {
  const dir = path.join(dataDir, 'tresc');
  mkdirSync(path.join(dir, 'flashcards'), { recursive: true });
  const card = (id, o = {}) => ({ id, term: id, meaning_pl: 'x', example: 'Ok.', ...o });
  writeFileSync(path.join(dir, 'flashcards', 'standup.json'), JSON.stringify({
    category: 'standup', title_pl: 'S', description_pl: 'd',
    cards: [card('standup-001'), card('standup-002', { example: '' }), card('standup-003', { meaning_pl: undefined }), card('standup-004', { example: undefined })],
  }));
  const saved = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = dir;
  const warn = console.warn;
  const warnings = [];
  console.warn = (m) => warnings.push(m);
  try {
    const [c] = await get('/api/flashcards/categories');
    assert.equal(c.total, 1);
    assert.deepEqual((await get('/api/flashcards/session?category=all')).cards.map((x) => x.id), ['standup-001']);
    assert.equal(warnings.filter((w) => /standup-00[234]/.test(w)).length, 3); // raz na kartę, nie przy każdym zapytaniu
  } finally {
    console.warn = warn;
    process.env.CONTENT_DIR = saved;
  }
});
