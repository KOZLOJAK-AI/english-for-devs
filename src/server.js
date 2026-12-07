import http from 'node:http';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDb } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', 'public');
const modulesDir = path.join(here, 'modules');
const MAX_BODY = 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Moduły API: wszystkie src/modules/*.js, w kolejności alfabetycznej.
const registrars = await Promise.all(
  readdirSync(modulesDir)
    .filter((f) => f.endsWith('.js'))
    .sort()
    .map(async (f) => (await import(pathToFileURL(path.join(modulesDir, f)))).default),
);

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

function decodeParam(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw Object.assign(new Error('Niepoprawny adres (zły znak % w ścieżce)'), { status: 400 });
  }
}

function matchPath(pattern, pathname) {
  const p = pattern.split('/');
  const a = pathname.split('/');
  if (p.length !== a.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeParam(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Za duże żądanie'), { status: 413 });
    chunks.push(c);
  }
  if (!size) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Niepoprawny JSON'), { status: 400 });
  }
}

export function createServer({ dataDir }) {
  const db = openDb(dataDir);
  const routes = [];
  const route = (method, pattern, handler) => routes.push({ method, pattern, handler });
  for (const register of registrars) register({ route, db });

  async function handleApi(req, res, url) {
    try {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const params = matchPath(r.pattern, url.pathname);
        if (!params) continue;
        const body = await readBody(req);
        const out = await r.handler({ query: Object.fromEntries(url.searchParams), body, params });
        return sendJson(res, 200, out ?? {});
      }
      sendJson(res, 404, { error: 'Nie znaleziono' });
    } catch (e) {
      const status = Number.isInteger(e.status) ? e.status : 500;
      if (status === 500) console.error(e);
      sendJson(res, status, { error: status === 500 ? 'Błąd serwera' : e.message });
    }
  }

  async function handleStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' });
      return res.end();
    }
    let rel;
    try {
      rel = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      return res.end();
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(publicDir, rel);
    if (!file.startsWith(publicDir + path.sep)) {
      res.writeHead(404);
      return res.end('Nie znaleziono');
    }
    try {
      const data = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache', // przeglądarka pyta serwer, czy plik się zmienił
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Nie znaleziono');
    }
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    return url.pathname.startsWith('/api/') ? handleApi(req, res, url) : handleStatic(req, res, url);
  });
  server.db = db;
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  const dataDir = path.resolve(process.env.DATA_DIR ?? './data');
  createServer({ dataDir }).listen(port, '0.0.0.0', () => {
    console.log(`English for Devs: http://0.0.0.0:${port} (dane: ${dataDir})`);
  });
}
