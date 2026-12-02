import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []).map((f) => ({ file: f, text: readFileSync(path.join(dir, f), 'utf8') }));

// Zwraca listę błędów w zbiorze plików fiszek [{file, text}] (pusta lista = zbiór poprawny).
export function validate(files) {
  const errors = [];
  const ids = new Set();
  const terms = new Map();
  const filled = (v) => typeof v === 'string' && v.trim() !== '';
  for (const { file, text } of files) {
    let j;
    try { j = JSON.parse(text); } catch (e) { errors.push(`${file}: niepoprawny JSON (${e.message})`); continue; }
    const cat = file.replace(/\.json$/, '');
    if (j.category !== cat) errors.push(`${file}: "category" musi być równe nazwie pliku (${cat})`);
    for (const k of ['title_pl', 'description_pl']) if (!filled(j[k])) errors.push(`${file}: brak ${k}`);
    if (!Array.isArray(j.cards)) { errors.push(`${file}: "cards" musi być tablicą`); continue; }
    for (const c of j.cards) {
      const where = `${file}/${c?.id}`;
      for (const k of ['id', 'term', 'meaning_pl', 'example']) if (!filled(c?.[k])) errors.push(`${where}: brak pola ${k}`);
      for (const k of ['example_pl', 'note_pl']) if (c?.[k] !== undefined && !filled(c[k])) errors.push(`${where}: ${k} jest puste (pomiń pole albo wpisz tekst)`);
      if (!filled(c?.id)) continue;
      if (ids.has(c.id)) errors.push(`${where}: powtórzone id`);
      ids.add(c.id);
      if (!/^[a-z0-9-]+-\d+$/.test(c.id) || !c.id.startsWith(`${cat}-`)) errors.push(`${where}: id ma mieć format ${cat}-<numer>`);
      if (filled(c.term)) {
        const key = c.term.trim().toLowerCase();
        if (terms.has(key)) errors.push(`${where}: term "${c.term}" już jest w ${terms.get(key)}`);
        terms.set(key, c.id);
      }
      if (filled(c.example)) {
        if (c.example.length > 200) errors.push(`${where}: example dłuższy niż 200 znaków`);
        if (!/[.!?]$/.test(c.example.trim())) errors.push(`${where}: example ma kończyć się kropką, ! lub ?`);
      }
    }
  }
  return errors;
}

test('content/flashcards/*.json spełnia kontrakt (jeśli są pliki)', () => {
  assert.deepEqual(validate(read(path.join(here, '..', 'content', 'flashcards'))), []);
});

test('fixtures testowe też spełniają kontrakt (walidator nie jest pusty)', () => {
  const files = read(path.join(here, 'fixtures', 'content', 'flashcards'));
  assert.ok(files.length >= 3);
  assert.deepEqual(validate(files), []);
});

test('walidator wyłapuje typowe błędy', () => {
  const card = (o) => ({ id: 'standup-001', term: 'blocker', meaning_pl: 'x', example: 'Ok.', ...o });
  const doc = (cards, category = 'standup') => JSON.stringify({ category, title_pl: 'S', description_pl: 'd', cards });
  const bad = [
    { file: 'standup.json', text: '{' },
    { file: 'meetings.json', text: doc([card({ id: 'standup-002', term: 'BLOCKER ' }), card({ id: 'meetings-001', term: 'a', example: 'no dot' })], 'meetings') },
    { file: 'standup.json', text: doc([card({}), card({ term: 'x', meaning_pl: ' ' }), card({ id: 'standup-003', term: 'Blocker', example: `${'a'.repeat(200)}.` })]) },
  ];
  const errors = validate(bad).join('\n');
  for (const re of [/niepoprawny JSON/, /id ma mieć format/, /już jest w/, /kończyć się/, /powtórzone id/, /brak pola meaning_pl/, /dłuższy niż 200/]) assert.match(errors, re);
});
