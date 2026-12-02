import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMistakes, usedPhrase } from '../public/screens/work.js'; // czyste funkcje ekranu (bez DOM)

const { exercises } = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'exercises.json'), 'utf8'));

test('wzorzec użyty jako odpowiedź: wszystkie zwroty „użyte”, zero błędów', () => {
  for (const x of exercises) {
    assert.deepEqual(findMistakes(x.model_answer, x.mistakes_pl), [], `${x.id}: błędy we wzorcu`);
    for (const k of x.key_phrases) assert.ok(usedPhrase(k.phrase, x.model_answer), `${x.id}: „${k.phrase}” nie rozpoznany`);
  }
});

test('zdanie z błędem Polaka jest podświetlane (zakres wskazuje wrong)', () => {
  for (const x of exercises) {
    for (const m of x.mistakes_pl.filter((y) => y.pattern)) {
      const text = `Hello. ${m.wrong} Bye.`;
      const hits = findMistakes(text, [m]);
      assert.ok(hits.length >= 1, `${x.id}: brak trafienia dla „${m.wrong}”`);
      assert.ok(m.wrong.toLowerCase().includes(text.slice(hits[0].start, hits[0].end).toLowerCase()));
    }
  }
});

test('zły wzorzec regex jest pomijany, nakładające się zakresy nie dublują tekstu', () => {
  assert.deepEqual(findMistakes('abc', [{ pattern: '(' }]), []);
  const r = findMistakes('I did a review today', [{ pattern: 'did a review' }, { pattern: 'a review today' }]);
  assert.equal(r.length, 1);
});

test('zwroty: odmiana słów i wieloznacznik „...”, brak zwrotu = nie użyty', () => {
  assert.ok(usedPhrase("I'm blocked on...", 'I am blocked on the deploy'));
  assert.ok(usedPhrase("I'm still waiting for...", 'Still waiting for review'));
  assert.ok(!usedPhrase("I'm blocked on...", 'Everything is fine today'));
  assert.ok(!usedPhrase('Could we discuss', ''));
});
