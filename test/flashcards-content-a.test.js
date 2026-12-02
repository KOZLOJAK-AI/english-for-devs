import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const names = ['standup', 'code-review', 'meetings'];
const dir = new URL('../content/flashcards/', import.meta.url);
const decks = Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync(new URL(`${n}.json`, dir), 'utf8'))]));
const filled = (v) => typeof v === 'string' && v.trim() !== '';

for (const name of names) {
  test(`fiszki ${name}: struktura i treść`, () => {
    const deck = decks[name];
    assert.equal(deck.category, name);
    assert.ok(filled(deck.title_pl) && filled(deck.description_pl));
    assert.ok(Array.isArray(deck.cards) && deck.cards.length >= 30, 'min. 30 kart');
    const ids = new Set();
    for (const c of deck.cards) {
      for (const f of ['id', 'term', 'meaning_pl', 'example', 'example_pl']) assert.ok(filled(c[f]), `${c.id}: puste pole ${f}`);
      assert.ok(c.id.startsWith(`${name}-`), `${c.id}: id musi zaczynać się od ${name}-`);
      assert.ok(!ids.has(c.id), `${c.id}: powtórzone id`);
      ids.add(c.id);
      assert.match(c.example, /[.!?]$/, `${c.id}: przykład musi kończyć się . ! lub ?`);
      assert.ok(c.example.length <= 200, `${c.id}: przykład za długi`);
    }
    const withNote = deck.cards.filter((c) => filled(c.note_pl)).length;
    assert.ok(withNote * 3 >= deck.cards.length, `note_pl w ${withNote}/${deck.cards.length} kart`);
  });
}

test('fiszki A: brak duplikatów term w trzech plikach', () => {
  const seen = new Map();
  for (const name of names) {
    for (const c of decks[name].cards) {
      const key = c.term.toLowerCase();
      assert.ok(!seen.has(key), `"${c.term}" jest w ${seen.get(key)} i ${name}`);
      seen.set(key, name);
    }
  }
  assert.ok(seen.size >= 90, 'min. 90 kart łącznie');
});
