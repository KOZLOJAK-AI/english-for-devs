import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoContent = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
const MAX_ANSWER = 8000;
const fail = (status, message) => Object.assign(new Error(message), { status });

// Czyta <CONTENT_DIR>/exercises.json przy każdym zapytaniu (plik jest mały). Brak lub zepsuty plik = brak ćwiczeń.
function loadExercises() {
  const file = path.join(process.env.CONTENT_DIR || repoContent, 'exercises.json');
  let j = {};
  try {
    j = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`Pominięto zepsuty plik ćwiczeń: ${e.message}`);
  }
  const exercises = (Array.isArray(j.exercises) ? j.exercises : []).filter((x) => x && typeof x.id === 'string' && typeof x.type === 'string');
  return { types: Array.isArray(j.types) ? j.types : [], exercises };
}

export default function register({ route, db }) {
  db.exec(`CREATE TABLE IF NOT EXISTS exercise_attempt (
    exercise_id TEXT PRIMARY KEY, answer TEXT NOT NULL, updated_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1)`);

  const doneIds = () => new Set(db.prepare('SELECT exercise_id FROM exercise_attempt').all().map((r) => r.exercise_id));

  route('GET', '/api/work/exercises', ({ query }) => {
    const { types, exercises } = loadExercises();
    const done = doneIds();
    const all = exercises.map((x) => ({ ...x, done: done.has(x.id) }));
    const list = query.type ? all.filter((x) => x.type === query.type) : all;
    return {
      types: types.map((t) => {
        const mine = all.filter((x) => x.type === t.id);
        return { id: t.id, title_pl: t.title_pl, total: mine.length, done: mine.filter((x) => x.done).length };
      }),
      exercises: list,
    };
  });

  const known = (id) => loadExercises().exercises.some((x) => x.id === id);

  route('GET', '/api/work/attempts/:id', ({ params }) => {
    const row = db.prepare('SELECT answer, updated_at, attempts FROM exercise_attempt WHERE exercise_id = ?').get(params.id);
    if (!row) throw fail(404, 'Nie ma jeszcze zapisanej odpowiedzi do tego ćwiczenia');
    return { answer: row.answer, updated_at: row.updated_at, attempts: row.attempts };
  });

  route('PUT', '/api/work/attempts/:id', ({ params, body }) => {
    if (!known(params.id)) throw fail(404, 'Nie ma takiego ćwiczenia');
    const answer = body?.answer;
    if (typeof answer !== 'string' || !answer.trim()) throw fail(400, 'Wpisz swoją odpowiedź (pole nie może być puste)');
    if (answer.length > MAX_ANSWER) throw fail(400, `Odpowiedź jest za długa (maks. ${MAX_ANSWER} znaków)`);
    db.prepare(`INSERT INTO exercise_attempt (exercise_id, answer, updated_at, attempts) VALUES (?, ?, ?, 1)
      ON CONFLICT(exercise_id) DO UPDATE SET answer = excluded.answer, updated_at = excluded.updated_at, attempts = attempts + 1`)
      .run(params.id, answer, new Date().toISOString());
    return { ok: true, attempts: db.prepare('SELECT attempts FROM exercise_attempt WHERE exercise_id = ?').get(params.id).attempts };
  });

  route('GET', '/api/work/stats', () => {
    const { exercises } = loadExercises();
    const done = doneIds();
    return { total: exercises.length, done: exercises.filter((x) => done.has(x.id)).length };
  });
}
