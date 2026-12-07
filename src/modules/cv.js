import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoContent = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
const MAX_VALUE = 500;
const MAX_KEYS = 20;
const fail = (status, message) => Object.assign(new Error(message), { status });

// Czyta <CONTENT_DIR>/cv.json przy każdym zapytaniu (plik jest mały). Brak lub zepsuty plik = pusta struktura.
function loadCv() {
  let j = {};
  try {
    j = JSON.parse(readFileSync(path.join(process.env.CONTENT_DIR || repoContent, 'cv.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`Pominięto zepsuty plik cv.json: ${e.message}`);
  }
  const list = (v) => (Array.isArray(v) ? v : []);
  const byId = new Map();
  const str = (v) => (typeof v === 'string' ? v : '');
  for (const t of list(j.templates)) {
    if (!t || typeof t.id !== 'string' || typeof t.text !== 'string' || byId.has(t.id)) continue;
    byId.set(t.id, {
      ...t,
      fields: list(t.fields).filter((f) => f && typeof f.key === 'string').map((f) => ({ ...f, label_pl: str(f.label_pl) || f.key, example: str(f.example) })),
      phrases: list(t.phrases).filter((p) => p && typeof p.phrase === 'string').map((p) => ({ ...p, meaning_pl: str(p.meaning_pl) })),
    });
  }
  return {
    sections: list(j.sections).filter((s) => s && typeof s.id === 'string'),
    templates: [...byId.values()],
    byId,
    action_verbs: list(j.action_verbs),
    bullet_upgrades: list(j.bullet_upgrades),
    cv_mistakes_pl: list(j.cv_mistakes_pl),
  };
}

export default function register({ route, db }) {
  db.exec(`CREATE TABLE IF NOT EXISTS cv_draft (
    template_id TEXT PRIMARY KEY, values_json TEXT NOT NULL, updated_at TEXT NOT NULL)`);

  const need = (id) => {
    const t = loadCv().byId.get(id);
    if (!t) throw fail(404, 'Nie ma takiego szablonu');
    return t;
  };

  route('GET', '/api/cv/content', () => {
    const { byId, sections, templates, ...rest } = loadCv();
    const drafts = {};
    for (const r of db.prepare('SELECT template_id, values_json FROM cv_draft').all()) {
      if (byId.has(r.template_id)) drafts[r.template_id] = JSON.parse(r.values_json);
    }
    return {
      sections: sections.map((s) => {
        const own = templates.filter((t) => t.section === s.id);
        return { ...s, total: own.length, drafts: own.filter((t) => drafts[t.id]).length };
      }),
      templates,
      ...rest,
      drafts,
    };
  });

  route('PUT', '/api/cv/drafts/:id', ({ params, body }) => {
    const t = need(params.id);
    const values = body?.values;
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw fail(400, 'Pole „values” musi być obiektem z tekstami');
    const entries = Object.entries(values);
    if (!entries.length) throw fail(400, 'Szkic musi mieć przynajmniej jedną wartość (pusty szkic usuwa się przez DELETE)');
    if (entries.length > MAX_KEYS) throw fail(400, `Za dużo pól (max ${MAX_KEYS})`);
    const known = new Set(t.fields.map((f) => f.key));
    for (const [k, v] of entries) {
      if (!known.has(k)) throw fail(400, `Szablon nie ma pola „${k}”`);
      if (typeof v !== 'string') throw fail(400, `Wartość pola „${k}” musi być tekstem`);
      if (v.length > MAX_VALUE) throw fail(400, `Wartość pola „${k}” jest za długa (max ${MAX_VALUE} znaków)`);
    }
    db.prepare(`INSERT INTO cv_draft (template_id, values_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(template_id) DO UPDATE SET values_json = excluded.values_json, updated_at = excluded.updated_at`)
      .run(params.id, JSON.stringify(Object.fromEntries(entries)), new Date().toISOString());
    return { ok: true };
  });

  route('DELETE', '/api/cv/drafts/:id', ({ params }) => {
    need(params.id);
    db.prepare('DELETE FROM cv_draft WHERE template_id = ?').run(params.id);
    return { ok: true };
  });
}
