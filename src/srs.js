// Uproszczony SM-2: czyste funkcje, bez bazy i bez zegara (dzień podaje wołający).
export const GRADES = ['again', 'hard', 'good', 'easy'];
export const MIN_EASE = 1.3;
export const MAX_EASE = 3.0; // górna granica, żeby "Łatwe" nie wystrzeliło odstępów w kosmos
export const DEFAULT_EASE = 2.5;
export const MAX_INTERVAL = 365; // dni; chroni też przed wyjściem poza zakres dat

export const newState = () => ({ reps: 0, interval_days: 0, ease: DEFAULT_EASE, due_day: null, lapses: 0 });

// Dzień jako 'YYYY-MM-DD' w strefie TZ (domyślnie Europe/Warsaw).
export function todayStr(date = new Date(), timeZone = process.env.TZ || 'Europe/Warsaw') {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(date);
}

// Dodaje dni do 'YYYY-MM-DD' (arytmetyka w UTC, więc bez kłopotów ze zmianą czasu i końcem miesiąca).
export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

const up = (x) => Math.min(MAX_INTERVAL, Math.ceil(Math.round(x * 1e6) / 1e6)); // w górę do pełnych dni, bez błędów zmiennoprzecinkowych
const ease2 = (e) => Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, e)) * 100) / 100;

function step({ reps, interval_days: iv, ease, lapses }, grade) {
  if (!GRADES.includes(grade)) throw new Error(`Zła ocena: ${grade}`);
  const good = reps === 0 ? 1 : reps === 1 ? 3 : up(iv * ease);
  switch (grade) {
    case 'again': return { reps: 0, interval_days: 0, ease: ease2(ease - 0.2), lapses: lapses + 1 };
    case 'hard': return { reps: reps + 1, interval_days: Math.max(1, up(iv * 1.2)), ease: ease2(ease - 0.15), lapses };
    case 'good': return { reps: reps + 1, interval_days: good, ease: ease2(ease), lapses };
    default: return { reps: reps + 1, interval_days: up(good * 1.3), ease: ease2(ease + 0.15), lapses }; // easy
  }
}

// Nowy stan karty po ocenie; 'again' wraca dziś (interwał 0).
export function review(state, grade, today) {
  const next = step(state, grade);
  return { ...next, due_day: addDays(today, next.interval_days) };
}

// Za ile dni wróci karta przy każdej ocenie: { again: 0, hard: 1, good: 1, easy: 2 }.
export function previewIntervals(state) {
  return Object.fromEntries(GRADES.map((g) => [g, step(state, g).interval_days]));
}
