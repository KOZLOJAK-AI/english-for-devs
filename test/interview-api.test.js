import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Test działa na prawdziwej treści z content/ (id i liczby bierzemy z odpowiedzi API, nie na sztywno).
const { createServer } = await import('../src/server.js');

let server, base, dataDir;
const get = async (p) => (await fetch(base + p)).json();
const put = (p, body) => fetch(base + p, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const reset = () => server.db.exec('DELETE FROM interview_answer');

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'efd-iv-'));
  server = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dataDir, { recursive: true, force: true });
});

test('lista pytań: kategorie z licznikami, pełna treść i answered=false na starcie', async () => {
  reset();
  const { categories, questions } = await get('/api/interview/questions');
  assert.ok(questions.length >= 30);
  assert.equal(categories.reduce((n, c) => n + c.total, 0), questions.length);
  assert.ok(categories.every((c) => c.title_pl && c.answered === 0));
  assert.ok(questions.every((q) => q.answered === false && q.question && q.model_answer && q.useful_phrases.length >= 4));
  assert.ok(questions.some((q) => q.star?.situation));
});

test('filtr ?category= zwraca tylko tę kategorię, a nieznana kategoria to 404 po polsku', async () => {
  const all = await get('/api/interview/questions');
  const { questions, categories } = await get('/api/interview/questions?category=behavioral');
  assert.ok(questions.length > 0 && questions.every((q) => q.category === 'behavioral'));
  assert.equal(categories.length, all.categories.length); // liczniki wszystkich kategorii zostają
  const bad = await fetch(`${base}/api/interview/questions?category=nie-ma`);
  assert.equal(bad.status, 404);
  assert.match((await bad.json()).error, /kategorii/);
});

test('zapis i odczyt odpowiedzi; kolejny zapis zwiększa attempts; liczniki i stats rosną', async () => {
  reset();
  const { questions } = await get('/api/interview/questions');
  const id = questions[0].id;
  const miss = await fetch(`${base}/api/interview/answers/${id}`);
  assert.equal(miss.status, 404);
  assert.match((await miss.json()).error, /odpowiedzi/);

  let r = await put(`/api/interview/answers/${id}`, { answer: '  Hello, I am a developer.  ' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, attempts: 1 });
  const saved = await get(`/api/interview/answers/${id}`);
  assert.equal(saved.answer, 'Hello, I am a developer.'); // przycięte
  assert.equal(saved.attempts, 1);
  assert.ok(!Number.isNaN(Date.parse(saved.updated_at)));

  r = await put(`/api/interview/answers/${id}`, { answer: 'Second try.' });
  assert.deepEqual(await r.json(), { ok: true, attempts: 2 });
  assert.equal((await get(`/api/interview/answers/${id}`)).answer, 'Second try.');

  const after = await get('/api/interview/questions');
  assert.equal(after.questions.find((q) => q.id === id).answered, true);
  assert.equal(after.categories.find((c) => c.id === questions[0].category).answered, 1);
  assert.deepEqual(await get('/api/interview/stats'), { total: questions.length, answered: 1 });
});

test('walidacja: pusta, same spacje, nie-tekst, za długa i złe id', async () => {
  reset();
  const { questions } = await get('/api/interview/questions');
  const id = questions[0].id;
  for (const body of [{ answer: '' }, { answer: '   \n ' }, { answer: 123 }, {}, { answer: null }]) {
    const r = await put(`/api/interview/answers/${id}`, body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match((await r.json()).error, /pusta/);
  }
  const long = await put(`/api/interview/answers/${id}`, { answer: 'a'.repeat(5001) });
  assert.equal(long.status, 400);
  assert.match((await long.json()).error, /za długa/);
  assert.equal((await put(`/api/interview/answers/${id}`, { answer: 'a'.repeat(5000) })).status, 200); // granica
  const none = await put('/api/interview/answers/nie-ma-takiego', { answer: 'x' });
  assert.equal(none.status, 404);
  assert.match((await none.json()).error, /pytania/);
  assert.equal((await fetch(`${base}/api/interview/answers/nie-ma-takiego`)).status, 404);
  assert.deepEqual(await get('/api/interview/stats').then((s) => s.answered), 1); // nic poza granicą nie zapisano
});

test('stats i answered ignorują odpowiedzi do pytań, których już nie ma w treści', async () => {
  reset();
  server.db.prepare("INSERT INTO interview_answer VALUES ('stare-pytanie-001', 'x', '2026-01-01T00:00:00.000Z', 1)").run();
  const s = await get('/api/interview/stats');
  assert.equal(s.answered, 0);
  const { categories } = await get('/api/interview/questions');
  assert.ok(categories.every((c) => c.answered === 0));
});

test('brak pliku treści = puste listy, bez błędu', async () => {
  const prev = process.env.CONTENT_DIR;
  const empty = mkdtempSync(path.join(tmpdir(), 'efd-iv-empty-'));
  process.env.CONTENT_DIR = empty;
  try {
    assert.deepEqual(await get('/api/interview/questions'), { categories: [], questions: [] });
    assert.deepEqual(await get('/api/interview/stats'), { total: 0, answered: 0 });
  } finally {
    if (prev === undefined) delete process.env.CONTENT_DIR; else process.env.CONTENT_DIR = prev;
    rmSync(empty, { recursive: true, force: true });
  }
});
