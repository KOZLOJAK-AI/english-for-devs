import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'exercises.json');
const data = JSON.parse(readFileSync(file, 'utf8')); // poprawny JSON
const { types, exercises } = data;
const TYPE_IDS = ['standup', 'code-review', 'pr-description', 'email', 'slack'];
const filled = (s) => typeof s === 'string' && s.trim().length > 0;
const norm = (s) => s.toLowerCase().replaceAll('’', "'");

// Reguła dopasowania zwrotu: „...” (lub „…”) w zwrocie to wieloznacznik. Każdy fragment między nimi musi wystąpić
// w model_answer, w tej kolejności (bez rozróżniania wielkości liter i rodzaju apostrofu).
function phraseInAnswer(phrase, answer) {
  const a = norm(answer);
  let from = 0;
  for (const part of norm(phrase).split(/\.\.\.|…/).map((p) => p.trim()).filter(Boolean)) {
    const i = a.indexOf(part, from);
    if (i < 0) return false;
    from = i + part.length;
  }
  return true;
}

test('typy: pięć oczekiwanych, z polskim tytułem', () => {
  assert.deepEqual(types.map((t) => t.id), TYPE_IDS);
  assert.ok(types.every((t) => filled(t.title_pl)));
});

test('ćwiczenia: min. 15 i min. 3 na każdy typ', () => {
  assert.ok(exercises.length >= 15, `jest ${exercises.length}`);
  for (const t of TYPE_IDS) assert.ok(exercises.filter((x) => x.type === t).length >= 3, `za mało ćwiczeń: ${t}`);
});

test('id unikalne, w formacie <typ>-<3 cyfry>, z prefiksem typu', () => {
  const ids = exercises.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const x of exercises) {
    assert.ok(TYPE_IDS.includes(x.type), `${x.id}: nieznany typ`);
    assert.match(x.id, new RegExp(`^${x.type}-\\d{3}$`), `${x.id}: zły format id`);
  }
});

test('pola obowiązkowe niepuste (context może być pusty), poziom 1-3', () => {
  for (const x of exercises) {
    for (const k of ['title_pl', 'scenario_pl', 'model_answer']) assert.ok(filled(x[k]), `${x.id}: puste ${k}`);
    assert.equal(typeof x.context, 'string', `${x.id}: context musi być tekstem`);
    assert.ok([1, 2, 3].includes(x.difficulty), `${x.id}: difficulty 1-3`);
  }
});

test('3-6 key_phrases, każdy występuje w model_answer (reguła: fragmenty bez „...”, bez wielkości liter)', () => {
  for (const x of exercises) {
    assert.ok(x.key_phrases.length >= 3 && x.key_phrases.length <= 6, `${x.id}: liczba key_phrases`);
    for (const k of x.key_phrases) {
      assert.ok(filled(k.phrase) && filled(k.meaning_pl), `${x.id}: pusty zwrot`);
      assert.ok(phraseInAnswer(k.phrase, x.model_answer), `${x.id}: „${k.phrase}” nie występuje w model_answer`);
    }
  }
});

test('2-4 mistakes_pl; pattern pasuje do wrong, nie pasuje do right ani do model_answer (flaga i, jak na ekranie)', () => {
  for (const x of exercises) {
    assert.ok(x.mistakes_pl.length >= 2 && x.mistakes_pl.length <= 4, `${x.id}: liczba mistakes_pl`);
    for (const m of x.mistakes_pl) {
      assert.ok(filled(m.wrong) && filled(m.right) && filled(m.why_pl), `${x.id}: puste pole błędu`);
      if (m.pattern === undefined) continue;
      const re = new RegExp(m.pattern, 'i'); // kompiluje się
      assert.ok(re.test(m.wrong), `${x.id}: pattern ${m.pattern} nie pasuje do wrong „${m.wrong}”`);
      assert.ok(!re.test(m.right), `${x.id}: pattern ${m.pattern} pasuje do right „${m.right}”`);
      assert.ok(!re.test(x.model_answer), `${x.id}: pattern ${m.pattern} pasuje do wzorca`);
    }
  }
});
