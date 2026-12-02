import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRADES, newState, review, previewIntervals, todayStr } from '../srs.js';

const repoContent = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'content');
const NEW_PER_DAY = 10;
const LEARNED_DAYS = 21;
const fail = (status, message) => Object.assign(new Error(message), { status });

// Wczytuje fiszki z <CONTENT_DIR>/flashcards/*.json przy każdym zapytaniu (pliki są małe; brak katalogu = brak fiszek).
// Zepsuty plik jest pomijany z ostrzeżeniem, żeby jeden błąd nie psuł całej nauki.
function loadCards() {
  const dir = path.join(process.env.CONTENT_DIR || repoContent, 'flashcards');
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { /* brak katalogu */ }
  const categories = [];
  const byId = new Map();
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
      const id = typeof j.category === 'string' && j.category ? j.category : f.slice(0, -5);
      const cards = (Array.isArray(j.cards) ? j.cards : [])
        .filter((c) => c && typeof c.id === 'string' && typeof c.term === 'string' && !byId.has(c.id))
        .map((c) => ({ ...c, category: id }));
      cards.forEach((c) => byId.set(c.id, c));
      categories.push({ id, title_pl: j.title_pl || id, description_pl: j.description_pl || '', cards });
    } catch (e) {
      console.warn(`Pominięto zepsuty plik fiszek ${f}: ${e.message}`);
    }
  }
  return { categories, byId };
}

export default function register({ route, db }) {
  db.exec(`CREATE TABLE IF NOT EXISTS card_state (
    card_id TEXT PRIMARY KEY, reps INTEGER NOT NULL, interval_days INTEGER NOT NULL, ease REAL NOT NULL,
    due_day TEXT NOT NULL, lapses INTEGER NOT NULL, last_reviewed TEXT, first_seen TEXT)`);

  const states = () => new Map(db.prepare('SELECT * FROM card_state').all().map((r) => [r.card_id, r]));
  const isDue = (s, today) => s && s.due_day <= today;

  route('GET', '/api/flashcards/categories', () => {
    const st = states();
    const today = todayStr();
    return loadCards().categories.map((c) => ({
      id: c.id, title_pl: c.title_pl, description_pl: c.description_pl,
      total: c.cards.length,
      new: c.cards.filter((x) => !st.has(x.id)).length,
      due: c.cards.filter((x) => isDue(st.get(x.id), today)).length,
      learned: c.cards.filter((x) => (st.get(x.id)?.interval_days ?? 0) >= LEARNED_DAYS).length,
    }));
  });

  route('GET', '/api/flashcards/session', ({ query }) => {
    const { categories } = loadCards();
    const catId = query.category || 'all';
    const pool = catId === 'all' ? categories.flatMap((c) => c.cards) : categories.find((c) => c.id === catId)?.cards;
    if (!pool) throw fail(404, 'Nie ma takiej kategorii fiszek');
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 20));
    const st = states();
    const today = todayStr();
    const due = pool.filter((c) => isDue(st.get(c.id), today)).sort((a, b) => st.get(a.id).due_day.localeCompare(st.get(b.id).due_day)).slice(0, limit);
    const introduced = db.prepare('SELECT COUNT(*) AS n FROM card_state WHERE first_seen = ?').get(today).n;
    const room = Math.max(0, Math.min(limit - due.length, NEW_PER_DAY - introduced));
    const fresh = pool.filter((c) => !st.has(c.id)).slice(0, room);
    const cards = [...due, ...fresh].map((c) => ({ ...c, isNew: !st.has(c.id), previews: previewIntervals(st.get(c.id) ?? newState()) }));
    return { cards };
  });

  route('POST', '/api/flashcards/review', ({ body }) => {
    const { cardId, grade } = body ?? {};
    if (!GRADES.includes(grade)) throw fail(400, 'Zła ocena (dozwolone: again, hard, good, easy)');
    if (typeof cardId !== 'string' || !loadCards().byId.has(cardId)) throw fail(404, 'Nie ma takiej fiszki');
    const today = todayStr();
    const prev = db.prepare('SELECT * FROM card_state WHERE card_id = ?').get(cardId) ?? newState();
    const next = review(prev, grade, today);
    db.prepare(`INSERT INTO card_state (card_id, reps, interval_days, ease, due_day, lapses, last_reviewed, first_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(card_id) DO UPDATE SET reps = excluded.reps, interval_days = excluded.interval_days, ease = excluded.ease,
        due_day = excluded.due_day, lapses = excluded.lapses, last_reviewed = excluded.last_reviewed`)
      .run(cardId, next.reps, next.interval_days, next.ease, next.due_day, next.lapses, today, today);
    return { ok: true, interval_days: next.interval_days, due_day: next.due_day, previews: previewIntervals(next) };
  });

  route('GET', '/api/flashcards/stats', () => {
    const { byId } = loadCards();
    const today = todayStr();
    const seen = [...states().values()].filter((s) => byId.has(s.card_id));
    return {
      total: byId.size,
      seen: seen.length,
      learned: seen.filter((s) => s.interval_days >= LEARNED_DAYS).length,
      dueToday: seen.filter((s) => s.due_day <= today).length,
      reviewedToday: seen.filter((s) => s.last_reviewed === today).length,
    };
  });
}
