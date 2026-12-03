import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMistakes } from '../public/screens/work.js'; // czyste funkcje ekranu (bez DOM)
import { usedPhrase } from '../public/screens/work-match.js';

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

test('zwroty: kolejne słowa, odmiana i skróty tolerowane, „...” to wieloznacznik', () => {
  assert.ok(usedPhrase("I'm blocked on...", 'I am blocked on the deploy.'));
  assert.ok(usedPhrase("I'm still waiting for...", "I'm still waiting for DevOps"));
  assert.ok(usedPhrase('Reviewed Tom\'s PR', 'Yesterday I reviewed Tom PR and merged it'));
  assert.ok(usedPhrase('Fixed the flaky', 'I FIXED the flaky tests'));
  assert.ok(usedPhrase('have been getting', 'accounts have been getting errors'));
  assert.ok(usedPhrase('Would... work for you?', 'Would 3 pm work for you'));
  assert.ok(usedPhrase('it\'s going to slip by...', 'It is going to slip by two days'));
});

test('zwroty: pojedyncze słowo z frazy nie wystarcza (no luck / as well / or do we need)', () => {
  assert.ok(!usedPhrase('no luck', 'I had luck with the cache'));
  assert.ok(usedPhrase('no luck', 'No luck so far.'));
  assert.ok(!usedPhrase('as well', 'It works well in production'));
  assert.ok(usedPhrase('as well', 'It works in production as well.'));
  assert.ok(!usedPhrase('or do we need', 'We need the header'));
  assert.ok(!usedPhrase('could someone help me with', 'someone could help'));
});

test('zwroty: fragmenty w kolejności; brak lub pusty tekst = nie użyty', () => {
  assert.ok(!usedPhrase('Would... work for you?', 'work for you, would 3 pm'));
  assert.ok(!usedPhrase("I'm blocked on...", ''));
  assert.ok(!usedPhrase('', 'anything'));
});

test('zwroty: liczba mnoga/pojedyncza i czasy (słowa na -e, -ss, -y), „timed out” = „times out”', () => {
  const yes = [['passes on my machine', 'The tests pass on my machine'], ['pass', 'it passes'], ['times out', 'the tests time out on CI'],
    ['times out', 'it timed out on CI'], ['any update on', 'any updates on'], ['No new dependencies', 'no new dependency'],
    ['dependency', 'dependencies'], ['no functional changes', 'no functional change'], ['change', 'changes'],
    ['My current estimate...', 'My current estimates are'], ['estimate', 'estimates'], ['time', 'times'], ['update', 'updates'],
    ['have been getting', 'they have been getting']];
  for (const [phrase, text] of yes) assert.ok(usedPhrase(phrase, text), `„${phrase}” powinno pasować do „${text}”`);
  assert.ok(!usedPhrase('is', 'I am here')); // krótkie słowa nie sklejają się po obcięciu końcówki
  assert.ok(!usedPhrase('pass', 'a bypass'));
});
