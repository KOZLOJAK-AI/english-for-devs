import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';

let server, base, dataDir;

before(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'efd-test-'));
  server = createServer({ dataDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dataDir, { recursive: true, force: true });
});

test('serwer startuje, /api/health odpowiada', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});

test('app.db powstaje w DATA_DIR', () => {
  assert.ok(existsSync(path.join(dataDir, 'app.db')));
});

test('/ zwraca HTML, a manifest jest poprawnym JSON-em', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(await home.text(), /<html/);

  const man = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(man.status, 200);
  const json = JSON.parse(await man.text());
  assert.equal(json.name, 'English for Devs');
  assert.equal(json.start_url, '/');
});

test('nieistniejące /api/x daje 404 JSON', async () => {
  const res = await fetch(`${base}/api/x`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.ok((await res.json()).error);
});

test('nie wychodzi poza katalog public/', async () => {
  const { port } = server.address();
  const status = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/..%2fpackage.json' }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject);
  });
  assert.equal(status, 404);
});

test('zły znak % w parametrze adresu daje 400 JSON po polsku, nie 500', async () => {
  const { port } = server.address();
  const res = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/api/interview/answers/%E0%A4%A' }, (r) => {
      let body = '';
      r.on('data', (c) => (body += c));
      r.on('end', () => resolve({ status: r.statusCode, type: r.headers['content-type'], body }));
    }).on('error', reject);
  });
  assert.equal(res.status, 400);
  assert.match(res.type, /application\/json/);
  assert.match(JSON.parse(res.body).error, /adres/);
});
