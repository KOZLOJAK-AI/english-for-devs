import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { createServer } = await import('../src/server.js');

let server, base, dataDir;
const json = (p, method, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const content = async () => (await fetch(base + '/api/cv/content')).json();
const reset = () => server.db.exec('DELETE FROM cv_draft');

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'efd-cv-'));
  server = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dataDir, { recursive: true, force: true });
});

test('content: sekcje z licznikami, szablony, listy pomocnicze i puste szkice', async () => {
  reset();
  const c = await content();
  assert.equal(c.sections.length, 5);
  assert.equal(c.sections.reduce((n, s) => n + s.total, 0), c.templates.length);
  assert.ok(c.sections.every((s) => s.drafts === 0));
  assert.ok(c.templates.length >= 36 && c.action_verbs.length >= 30 && c.bullet_upgrades.length >= 15 && c.cv_mistakes_pl.length >= 10);
  assert.deepEqual(c.drafts, {});
});

test('szkic: zapis, odczyt w content, nadpisanie, licznik sekcji i reset (DELETE)', async () => {
  reset();
  const t = (await content()).templates.find((x) => x.section === 'recruiter');
  const key = t.fields[0].key;
  let r = await json(`/api/cv/drafts/${t.id}`, 'PUT', { values: { [key]: 'Ann' } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  let c = await content();
  assert.deepEqual(c.drafts[t.id], { [key]: 'Ann' });
  assert.equal(c.sections.find((s) => s.id === 'recruiter').drafts, 1);

  await json(`/api/cv/drafts/${t.id}`, 'PUT', { values: { [key]: 'Bob' } });
  assert.deepEqual((await content()).drafts[t.id], { [key]: 'Bob' });

  r = await json(`/api/cv/drafts/${t.id}`, 'DELETE');
  assert.deepEqual(await r.json(), { ok: true });
  c = await content();
  assert.deepEqual(c.drafts, {});
  assert.equal(c.sections.find((s) => s.id === 'recruiter').drafts, 0);
  assert.equal((await json(`/api/cv/drafts/${t.id}`, 'DELETE')).status, 200); // brak szkicu to nie błąd
});

test('walidacja: nieznane id (404), obce klucze, zły typ, za długa wartość, za dużo kluczy (400) - po polsku', async () => {
  reset();
  const t = (await content()).templates[0];
  const key = t.fields[0].key;
  const put = (id, body) => json(`/api/cv/drafts/${id}`, 'PUT', body);
  const bad = async (res, status, re) => {
    assert.equal(res.status, status);
    assert.match((await res.json()).error, re);
  };
  await bad(await put('nie-ma-001', { values: {} }), 404, /szablonu/);
  await bad(await json('/api/cv/drafts/nie-ma-001', 'DELETE'), 404, /szablonu/);
  await bad(await put('nie-ma-001', { values: { x: 1 } }), 404, /szablonu/); // 404 przed 400
  await bad(await put(t.id, { values: { obcy: 'x' } }), 400, /pola/);
  await bad(await put(t.id, { values: { constructor: 'x' } }), 400, /pola/);
  await bad(await put(t.id, { values: { [key]: 5 } }), 400, /tekstem/);
  await bad(await put(t.id, { values: { [key]: 'x'.repeat(501) } }), 400, /za długa/);
  await bad(await put(t.id, { values: [key] }), 400, /obiektem/);
  await bad(await put(t.id, { values: null }), 400, /obiektem/);
  await bad(await put(t.id, { values: {} }), 400, /przynajmniej jedną/);
  await bad(await put(t.id, {}), 400, /obiektem/);
  assert.equal((await put(t.id, { values: { [key]: 'x'.repeat(500) } })).status, 200);
  assert.deepEqual((await content()).drafts[t.id], { [key]: 'x'.repeat(500) });
  const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 'x']));
  await bad(await put(t.id, { values: many }), 400, /Za dużo/);
});

test('content normalizuje szablon bez phrases i bez example', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'efd-cv-norm-'));
  const old = process.env.CONTENT_DIR;
  writeFileSync(path.join(dir, 'cv.json'), JSON.stringify({ sections: [{ id: 's', title_pl: 'S' }], templates: [{ id: 's-001', section: 's', text: 'Hi {{a}}', fields: [{ key: 'a' }] }] }));
  process.env.CONTENT_DIR = dir;
  try {
    const t = (await content()).templates[0];
    assert.deepEqual(t.phrases, []);
    assert.deepEqual(t.fields, [{ key: 'a', label_pl: 'a', example: '' }]);
  } finally {
    if (old === undefined) delete process.env.CONTENT_DIR; else process.env.CONTENT_DIR = old;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('szkice nieznanych (usuniętych z treści) szablonów nie wracają w content', async () => {
  reset();
  server.db.prepare('INSERT INTO cv_draft VALUES (?, ?, ?)').run('stare-001', '{"a":"b"}', new Date().toISOString());
  assert.deepEqual((await content()).drafts, {});
});

test('brak pliku cv.json (inny CONTENT_DIR) = pusta struktura, bez błędu', async () => {
  const empty = mkdtempSync(path.join(tmpdir(), 'efd-cv-empty-'));
  const old = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = empty;
  try {
    const c = await content();
    assert.deepEqual([c.sections, c.templates, c.action_verbs, c.drafts], [[], [], [], {}]);
    mkdirSync(empty, { recursive: true });
    writeFileSync(path.join(empty, 'cv.json'), '{zepsuty');
    assert.equal((await fetch(base + '/api/cv/content')).status, 200);
  } finally {
    if (old === undefined) delete process.env.CONTENT_DIR; else process.env.CONTENT_DIR = old;
    rmSync(empty, { recursive: true, force: true });
  }
});
