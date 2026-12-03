import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELD_RE, templateKeys, fillText } from '../public/screens/cv-fill.js';

const cv = JSON.parse(readFileSync(new URL('../content/cv.json', import.meta.url), 'utf8'));
const SECTIONS = ['summary', 'experience', 'skills', 'linkedin', 'recruiter'];
const MIN = { summary: 6, experience: 8, skills: 4, linkedin: 8, recruiter: 10 };
const nonEmpty = (s) => typeof s === 'string' && s.trim() !== '';
const examples = (t) => Object.fromEntries(t.fields.map((f) => [f.key, f.example]));
const inSection = (id) => cv.templates.filter((t) => t.section === id);

test('sekcje i minimalne liczby szablonów oraz list pomocniczych', () => {
  assert.deepEqual(cv.sections.map((s) => s.id), SECTIONS);
  assert.ok(cv.sections.every((s) => nonEmpty(s.title_pl) && nonEmpty(s.description_pl)));
  for (const id of SECTIONS) assert.ok(inSection(id).length >= MIN[id], `sekcja ${id}: za mało szablonów`);
  assert.ok(cv.templates.every((t) => SECTIONS.includes(t.section)));
  assert.ok(cv.action_verbs.length >= 30);
  assert.ok(cv.bullet_upgrades.length >= 15);
  assert.ok(cv.cv_mistakes_pl.length >= 10);
});

test('id unikalne i w formacie <sekcja>-<3 cyfry>', () => {
  const ids = cv.templates.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of cv.templates) assert.match(t.id, new RegExp(`^${t.section}-\\d{3}$`));
});

test('brak pustych pól', () => {
  for (const t of cv.templates) {
    for (const k of ['title_pl', 'use_pl', 'text', 'tips_pl']) assert.ok(nonEmpty(t[k]), `${t.id}.${k}`);
    assert.ok(t.fields.length > 0, `${t.id}: brak pól`);
    for (const f of t.fields) assert.ok(nonEmpty(f.key) && nonEmpty(f.label_pl) && nonEmpty(f.example), `${t.id}: pole ${f.key}`);
    for (const p of t.phrases) assert.ok(nonEmpty(p.phrase) && nonEmpty(p.meaning_pl), `${t.id}: zwrot`);
  }
  for (const v of cv.action_verbs) assert.ok(nonEmpty(v.verb) && nonEmpty(v.meaning_pl) && nonEmpty(v.example));
  for (const u of cv.bullet_upgrades) assert.ok(nonEmpty(u.weak) && nonEmpty(u.strong) && nonEmpty(u.why_pl));
  for (const m of cv.cv_mistakes_pl) assert.ok(nonEmpty(m.mistake_pl) && nonEmpty(m.fix_pl));
});

test('{{klucz}} z tekstu <-> fields (w obie strony), klucze unikalne, limit 20 pól i 500 znaków przykładu', () => {
  for (const t of cv.templates) {
    const used = templateKeys(t.text).sort();
    const keys = t.fields.map((f) => f.key);
    assert.equal(new Set(keys).size, keys.length, `${t.id}: powtórzony klucz`);
    assert.deepEqual(used, [...keys].sort(), `${t.id}: niezgodność {{klucz}} i fields`);
    assert.ok(keys.length <= 20 && t.fields.every((f) => f.example.length <= 500), t.id);
    assert.ok(!t.text.replace(FIELD_RE, '').match(/\{\{|\}\}/), `${t.id}: zepsute nawiasy`);
  }
});

test('2-5 zwrotów, każdy występuje w tekście szablonu', () => {
  for (const t of cv.templates) {
    assert.ok(t.phrases.length >= 2 && t.phrases.length <= 5, `${t.id}: ${t.phrases.length} zwrotów`);
    for (const p of t.phrases) assert.ok(t.text.toLowerCase().includes(p.phrase.toLowerCase()), `${t.id}: brak zwrotu „${p.phrase}” w tekście`);
  }
});

test('czasowniki akcji: bez duplikatów, a przykład zawiera czasownik', () => {
  const verbs = cv.action_verbs.map((v) => v.verb.toLowerCase());
  assert.equal(new Set(verbs).size, verbs.length);
  for (const v of cv.action_verbs) assert.ok(v.example.toLowerCase().includes(v.verb.toLowerCase()), `${v.verb}: przykład bez czasownika`);
});

test('limity znaków (max_chars): nagłówki LinkedIn 220, zaproszenie 300 - po wypełnieniu przykładami', () => {
  const limited = cv.templates.filter((t) => t.max_chars);
  assert.ok(limited.filter((t) => t.section === 'linkedin' && t.max_chars === 220).length >= 5, 'min. 5 nagłówków z limitem 220');
  assert.ok(limited.filter((t) => t.section === 'linkedin' && t.max_chars === 300).length >= 1, 'min. 1 zaproszenie z limitem 300');
  for (const t of limited) assert.ok(fillText(t.text, examples(t)).length <= t.max_chars, `${t.id}: za długi po wypełnieniu`);
});

test('liczby: jednostka jest w wartości pola, a nie w tekście szablonu (1 year / 5 years)', () => {
  for (const t of cv.templates) {
    assert.doesNotMatch(t.text, /\{\{[a-z0-9_]+\}\}\s+(years?|hours?|months?|weeks?|days?|pull requests?|developers?|engineers?)\b/i, `${t.id}: jednostka po {{klucz}}`);
    for (const f of t.fields.filter((x) => x.key === 'years')) assert.match(f.example, /^\d+ years?$/, `${t.id}: years bez jednostki`);
  }
});

test('jakość angielskiego: bez „I/my” w CV, bez kwot, poprawna pisownia technologii', () => {
  for (const t of [...inSection('summary'), ...inSection('experience'), ...inSection('skills')]) {
    assert.doesNotMatch(t.text, /\b(I|my|I'm|I've)\b/, `${t.id}: zaimek w tekście CV`);
  }
  const money = /\b(PLN|EUR|USD|GBP)\b|[$€£]|\b\d+\s?k\b/i;
  for (const t of inSection('recruiter')) {
    assert.doesNotMatch(fillText(t.text, examples(t)), money, `${t.id}: kwota w tekście`);
  }
  const wrong = /\b(Javascript|Postgresql|Postgres SQL|Github|nodejs|Typescript|Mongodb|Nodejs)\b/;
  const all = [...cv.templates.flatMap((t) => [t.text, ...t.fields.map((f) => f.example)]), ...cv.action_verbs.map((v) => v.example), ...cv.bullet_upgrades.flatMap((u) => [u.weak, u.strong])];
  for (const s of all) assert.doesNotMatch(s, wrong, s);
});
