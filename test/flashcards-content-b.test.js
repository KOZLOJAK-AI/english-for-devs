import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'flashcards');
const categories = ['interview', 'technical'];
const sets = categories.map((name) => ({ name, json: JSON.parse(readFileSync(path.join(dir, `${name}.json`), 'utf8')) }));
const filled = (v) => typeof v === 'string' && v.trim() !== '';

for (const { name, json } of sets) {
  test(`${name}: kategoria, liczba kart i pola obowiązkowe`, () => {
    assert.equal(json.category, name);
    assert.ok(json.cards.length >= 45, `za mało kart: ${json.cards.length}`);
    for (const c of json.cards) {
      for (const k of ['id', 'term', 'meaning_pl', 'example', 'example_pl']) assert.ok(filled(c[k]), `${c.id}: brak ${k}`);
    }
  });

  test(`${name}: id unikalne i z prefiksem kategorii`, () => {
    const ids = json.cards.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, new RegExp(`^${name}-\\d{3}$`));
  });

  test(`${name}: example kończy się . ! ? i ma najwyżej 200 znaków`, () => {
    for (const c of json.cards) {
      assert.match(c.example.trim(), /[.!?]$/, `${c.id}: zły koniec zdania`);
      assert.ok(c.example.length <= 200, `${c.id}: za długie`);
    }
  });

  test(`${name}: note_pl jest w co najmniej 1/3 kart`, () => {
    const withNote = json.cards.filter((c) => filled(c.note_pl)).length;
    assert.ok(withNote * 3 >= json.cards.length, `notatki: ${withNote}/${json.cards.length}`);
  });
}

test('brak duplikatów term w obu plikach (bez wielkości liter)', () => {
  const terms = sets.flatMap(({ json }) => json.cards.map((c) => c.term.trim().toLowerCase()));
  assert.equal(new Set(terms).size, terms.length);
  assert.ok(terms.length >= 90);
});
