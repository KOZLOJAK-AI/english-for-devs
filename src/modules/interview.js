import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoContent = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
const MAX_ANSWER = 5000;
const fail = (status, message) => Object.assign(new Error(message), { status });

// Czyta <CONTENT_DIR>/interview.json przy każdym zapytaniu (plik jest mały). Brak lub zepsuty plik = pusta lista.
function loadInterview() {
  let j = {};
  try {
    j = JSON.parse(readFileSync(path.join(process.env.CONTENT_DIR || repoContent, 'interview.json'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn(`Pominięto zepsuty plik interview.json: ${e.message}`);
  }
  const categories = (Array.isArray(j.categories) ? j.categories : []).filter((c) => c && typeof c.id === 'string');
  const byId = new Map();
  for (const q of Array.isArray(j.questions) ? j.questions : []) {
    if (q && typeof q.id === 'string' && typeof q.question === 'string' && !byId.has(q.id)) byId.set(q.id, q);
  }
  return { categories, questions: [...byId.values()], byId };
}

export default function register({ route, db }) {
  db.exec(`CREATE TABLE IF NOT EXISTS interview_answer (
    question_id TEXT PRIMARY KEY, answer TEXT NOT NULL, updated_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 1)`);

  const answeredIds = () => new Set(db.prepare('SELECT question_id FROM interview_answer').all().map((r) => r.question_id));
  const need = (id) => {
    if (!loadInterview().byId.has(id)) throw fail(404, 'Nie ma takiego pytania');
  };

  route('GET', '/api/interview/questions', ({ query }) => {
    const { categories, questions } = loadInterview();
    const done = answeredIds();
    if (query.category && !categories.some((c) => c.id === query.category)) throw fail(404, 'Nie ma takiej kategorii pytań');
    return {
      categories: categories.map((c) => {
        const own = questions.filter((q) => q.category === c.id);
        return { id: c.id, title_pl: c.title_pl || c.id, total: own.length, answered: own.filter((q) => done.has(q.id)).length };
      }),
      questions: questions.filter((q) => !query.category || q.category === query.category).map((q) => ({ ...q, answered: done.has(q.id) })),
    };
  });

  route('GET', '/api/interview/answers/:id', ({ params }) => {
    need(params.id);
    const row = db.prepare('SELECT answer, updated_at, attempts FROM interview_answer WHERE question_id = ?').get(params.id);
    if (!row) throw fail(404, 'Nie ma jeszcze odpowiedzi na to pytanie');
    return { answer: row.answer, updated_at: row.updated_at, attempts: row.attempts };
  });

  route('PUT', '/api/interview/answers/:id', ({ params, body }) => {
    need(params.id);
    const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';
    if (!answer) throw fail(400, 'Odpowiedź nie może być pusta');
    if (answer.length > MAX_ANSWER) throw fail(400, `Odpowiedź jest za długa (max ${MAX_ANSWER} znaków)`);
    db.prepare(`INSERT INTO interview_answer (question_id, answer, updated_at, attempts) VALUES (?, ?, ?, 1)
      ON CONFLICT(question_id) DO UPDATE SET answer = excluded.answer, updated_at = excluded.updated_at, attempts = attempts + 1`)
      .run(params.id, answer, new Date().toISOString());
    return { ok: true, attempts: db.prepare('SELECT attempts FROM interview_answer WHERE question_id = ?').get(params.id).attempts };
  });

  route('GET', '/api/interview/stats', () => {
    const { byId } = loadInterview();
    return { total: byId.size, answered: [...answeredIds()].filter((id) => byId.has(id)).length };
  });
}
