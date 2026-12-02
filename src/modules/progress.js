// Postęp i serie: dzienny cel w "jednostkach nauki" (jedna fiszka / jedno ćwiczenie).
const KINDS = ['flashcard', 'interview', 'work', 'cv'];
const DEFAULT_GOAL = 10;

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Dzień jako tekst YYYY-MM-DD w strefie TZ (domyślnie Europe/Warsaw); TZ czytane przy każdym wywołaniu.
export function dayKey(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: process.env.TZ || 'Europe/Warsaw' }).format(date);
}

// Arytmetyka na samych datach (UTC), więc bez problemów ze zmianą czasu.
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// days: [{day, units, goal}] (po jednym wpisie na dzień; goal = migawka celu z tego dnia).
// Dzień zaliczony: units >= goal. Seria liczy się do dziś, a gdy dziś jeszcze nie zaliczony - do wczoraj.
export function computeStreak(days, today) {
  const reached = new Set(days.filter((d) => d.units >= d.goal).map((d) => d.day));
  let streak = 0;
  for (let d = reached.has(today) ? today : addDays(today, -1); reached.has(d); d = addDays(d, -1)) streak++;
  let best = 0;
  let run = 0;
  let prev;
  for (const d of [...reached].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { streak, best };
}

export default function register({ route, db }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity_log (day TEXT NOT NULL, kind TEXT NOT NULL, units INTEGER NOT NULL, PRIMARY KEY (day, kind));
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS day_goal (day TEXT PRIMARY KEY, goal INTEGER NOT NULL);
  `);

  const getGoal = () => {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'goal'").get();
    return isInt(Number(row?.value), 1, 200) ? Number(row.value) : DEFAULT_GOAL;
  };
  const snapshotGoal = (day) =>
    db.prepare('INSERT INTO day_goal (day, goal) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET goal = excluded.goal').run(day, getGoal());

  function progress(today) {
    const goal = getGoal();
    const rows = db.prepare(
      'SELECT a.day, SUM(a.units) AS units, COALESCE(g.goal, ?) AS goal FROM activity_log a LEFT JOIN day_goal g ON g.day = a.day GROUP BY a.day',
    ).all(goal);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const { streak, best } = computeStreak(rows, today);
    const units = byDay.get(today)?.units ?? 0;
    const last7 = [];
    for (let i = 6; i >= 0; i--) {
      const day = addDays(today, -i);
      const r = byDay.get(day);
      last7.push({ day, units: r?.units ?? 0, reached: !!r && r.units >= r.goal });
    }
    const byKind = Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const r of db.prepare('SELECT kind, units FROM activity_log WHERE day = ?').all(today)) byKind[r.kind] = r.units;
    return {
      today: { day: today, units, goal, reached: units >= goal },
      streak, best, last7, byKind,
      total: rows.reduce((s, r) => s + r.units, 0),
    };
  }

  route('POST', '/api/activity', ({ body }) => {
    if (!body || typeof body !== 'object') throw bad('Brak danych w żądaniu');
    if (!KINDS.includes(body.kind)) throw bad(`Nieznany rodzaj aktywności (dozwolone: ${KINDS.join(', ')})`);
    if (!isInt(body.units, 1, 100)) throw bad('Liczba jednostek musi być liczbą całkowitą od 1 do 100');
    const today = dayKey();
    db.exec('BEGIN');
    try {
      db.prepare(
        'INSERT INTO activity_log (day, kind, units) VALUES (?, ?, ?) ON CONFLICT(day, kind) DO UPDATE SET units = units + excluded.units',
      ).run(today, body.kind, body.units);
      snapshotGoal(today);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    const { today: t, streak } = progress(today);
    return { today: t, streak };
  });

  route('GET', '/api/progress', () => progress(dayKey()));

  route('PUT', '/api/settings/goal', ({ body }) => {
    if (!isInt(body?.goal, 1, 200)) throw bad('Cel dzienny musi być liczbą całkowitą od 1 do 200');
    db.exec('BEGIN');
    try {
      db.prepare("INSERT INTO settings (key, value) VALUES ('goal', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(body.goal));
      snapshotGoal(dayKey());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { goal: body.goal };
  });
}
