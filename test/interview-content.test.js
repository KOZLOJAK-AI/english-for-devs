import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { phraseUsed, normalizeWords } from '../public/screens/interview-match.js';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'interview.json');
const MIN = { 'about-you': 8, projects: 7, behavioral: 9, technical: 8 };
const filled = (v) => typeof v === 'string' && v.trim() !== '';
const words = (s) => s.trim().split(/\s+/).length;

let j;
test('content/interview.json to poprawny JSON z kategoriami i pytaniami', () => {
  j = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(Array.isArray(j.categories) && Array.isArray(j.questions));
  assert.deepEqual(j.categories.map((c) => c.id), Object.keys(MIN));
  for (const c of j.categories) assert.ok(filled(c.title_pl), `kategoria ${c.id}: brak title_pl`);
});

test('co najmniej 30 pytań i minimalne liczby w kategoriach (8/7/9/8)', () => {
  assert.ok(j.questions.length >= 30, `jest tylko ${j.questions.length} pytań`);
  for (const [cat, min] of Object.entries(MIN)) {
    const n = j.questions.filter((q) => q.category === cat).length;
    assert.ok(n >= min, `${cat}: ${n} pytań, potrzeba ${min}`);
  }
});

test('id unikalne i z prefiksem kategorii <kategoria>-<3 cyfry>; pytania niepuste i bez duplikatów', () => {
  const ids = new Set();
  const questions = new Set();
  for (const q of j.questions) {
    assert.ok(MIN[q.category] !== undefined, `${q.id}: nieznana kategoria ${q.category}`);
    assert.match(q.id, new RegExp(`^${q.category}-\\d{3}$`), `${q.id}: zły format id`);
    assert.ok(!ids.has(q.id), `${q.id}: powtórzone id`);
    ids.add(q.id);
    assert.ok(filled(q.question), `${q.id}: puste pytanie`);
    const key = q.question.trim().toLowerCase();
    assert.ok(!questions.has(key), `${q.id}: duplikat pytania`);
    questions.add(key);
  }
});

test('każde pytanie ma hint_pl, tips_pl i model_answer 40-200 słów (cel: 70-130)', () => {
  for (const q of j.questions) {
    assert.ok(filled(q.hint_pl), `${q.id}: brak hint_pl`);
    assert.ok(filled(q.tips_pl), `${q.id}: brak tips_pl`);
    assert.ok(filled(q.model_answer), `${q.id}: brak model_answer`);
    const n = words(q.model_answer);
    assert.ok(n >= 40 && n <= 200, `${q.id}: model_answer ma ${n} słów`);
  }
});

test('behavioral ma komplet star (4 pola), a model_answer to te cztery części złożone w całość; inne kategorie bez star', () => {
  for (const q of j.questions) {
    if (q.category !== 'behavioral') { assert.equal(q.star, undefined, `${q.id}: star tylko dla behavioral`); continue; }
    for (const k of ['situation', 'task', 'action', 'result']) assert.ok(filled(q.star?.[k]), `${q.id}: brak star.${k}`);
    const { situation, task, action, result } = q.star;
    assert.equal(q.model_answer, [situation, task, action, result].join(' '), `${q.id}: model_answer ≠ S+T+A+R`);
  }
});

test('4-7 przydatnych zwrotów na pytanie, każdy z tłumaczeniem; błędy Polaków 0-3 i kompletne', () => {
  for (const q of j.questions) {
    const p = q.useful_phrases;
    assert.ok(Array.isArray(p) && p.length >= 4 && p.length <= 7, `${q.id}: ${p?.length} zwrotów (ma być 4-7)`);
    for (const x of p) assert.ok(filled(x.phrase) && filled(x.meaning_pl), `${q.id}: zwrot bez phrase lub meaning_pl`);
    assert.ok(Array.isArray(q.mistakes_pl) && q.mistakes_pl.length <= 3, `${q.id}: mistakes_pl 0-3`);
    for (const m of q.mistakes_pl) {
      assert.ok(filled(m.wrong) && filled(m.right) && filled(m.why_pl), `${q.id}: niekompletny błąd`);
      assert.notEqual(m.wrong, m.right, `${q.id}: wrong = right`);
    }
  }
});

// REGUŁA DOPASOWANIA (ta sama, której używa ekran do oznaczania użytych zwrotów - phraseUsed w interview-match.js):
// zwrot dzielimy na fragmenty w miejscach "...", a każdy fragment musi wystąpić w model_answer jako kolejne słowa
// (w tej samej kolejności). Wielkość liter i interpunkcja nie grają roli, a proste odmiany (-s/-ed/-ing, skróty,
// formy be/have) są wyrównywane, więc wystarcza dosłowne wystąpienie zwrotu lub jego prosta odmiana.
test('każdy zwrot z useful_phrases występuje w model_answer (fragmenty między "..." jako kolejne słowa)', () => {
  for (const q of j.questions) {
    for (const { phrase } of q.useful_phrases) {
      assert.ok(normalizeWords(phrase).length > 0, `${q.id}: zwrot "${phrase}" jest pusty`);
      assert.ok(phraseUsed(phrase, q.model_answer), `${q.id}: zwrot "${phrase}" nie występuje w model_answer`);
    }
  }
});

test('odpowiedź w sprawie wynagrodzenia nie zawiera kwot ani cyfr', () => {
  const q = j.questions.find((x) => /salary/i.test(x.question));
  assert.ok(q, 'brak pytania o wynagrodzenie');
  assert.doesNotMatch(q.model_answer, /\d|[$€£]|\b(pln|usd|eur)\b/i);
});
