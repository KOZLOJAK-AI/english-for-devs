import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.CONTENT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'content');
const { createServer } = await import('../src/server.js');

let server, base, dataDir;
const get = (p) => fetch(base + p);
const put = (id, body) => fetch(`${base}/api/work/attempts/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'efd-work-'));
  server = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dataDir, { recursive: true, force: true });
});

test('lista: typy z licznikami i ćwiczenia z done; filtr ?type=', async () => {
  const j = await (await get('/api/work/exercises')).json();
  assert.deepEqual(j.types.map((t) => [t.id, t.total, t.done]), [['standup', 2, 0], ['slack', 1, 0], ['email', 0, 0]]);
  assert.equal(j.exercises.length, 3);
  assert.ok(j.exercises.every((x) => x.done === false && x.model_answer));
  const s = await (await get('/api/work/exercises?type=slack')).json();
  assert.deepEqual(s.exercises.map((x) => x.id), ['slack-001']);
  assert.equal(s.types.length, 3); // chipy zawsze pokazują wszystkie typy
});

test('odczyt przed zapisem: 404 po polsku', async () => {
  const r = await get('/api/work/attempts/standup-001');
  assert.equal(r.status, 404);
  assert.match((await r.json()).error, /Nie ma/);
});

test('zapis i odczyt; attempts rośnie przy kolejnym zapisie; done i stats', async () => {
  let r = await put('standup-001', { answer: 'Yesterday I finished the task.' });
  assert.deepEqual(await r.json(), { ok: true, attempts: 1 });
  r = await put('standup-001', { answer: 'Second try.' });
  assert.deepEqual(await r.json(), { ok: true, attempts: 2 });
  const a = await (await get('/api/work/attempts/standup-001')).json();
  assert.equal(a.answer, 'Second try.');
  assert.equal(a.attempts, 2);
  assert.ok(!Number.isNaN(Date.parse(a.updated_at)));
  const j = await (await get('/api/work/exercises')).json();
  assert.equal(j.exercises.find((x) => x.id === 'standup-001').done, true);
  assert.equal(j.types.find((t) => t.id === 'standup').done, 1);
  assert.deepEqual(await (await get('/api/work/stats')).json(), { total: 3, done: 1 });
});

test('walidacja: pusta, za długa, zły typ, nieznane id', async () => {
  for (const body of [{}, { answer: '' }, { answer: '   ' }, { answer: 5 }, { answer: 'x'.repeat(8001) }]) {
    const r = await put('standup-002', body);
    assert.equal(r.status, 400);
    assert.ok((await r.json()).error);
  }
  assert.equal((await put('standup-002', { answer: 'x'.repeat(8000) })).status, 200);
  const r = await put('nie-ma-001', { answer: 'abc' });
  assert.equal(r.status, 404);
  assert.match((await r.json()).error, /Nie ma takiego ćwiczenia/);
});
