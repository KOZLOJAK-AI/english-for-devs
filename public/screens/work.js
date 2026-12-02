// Ekran „Codzienna praca”: ćwiczenia pisania (standup, code review, opis PR, mail, Slack).
// Stan (wybrany typ, otwarte ćwiczenie) trzymamy tutaj, bo router nie obsługuje podścieżek.
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* tryb prywatny */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* tryb prywatny */ } },
};
const draftKey = (id) => `efd-work-draft-${id}`;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}

const countWords = (t) => t.trim().split(/\s+/).filter(Boolean).length;
const looksLikeCode = (s) => /(^[+-] |^ ?[+-]\s|=>|->|[{}]|\bat \S+ \(|^\d\d:\d\d|^(GET|POST|PUT|DELETE) |✕|FAIL\b|Error\b)/m.test(s);

// --- Podświetlanie błędów: wzorce z treści ćwiczenia, wyniki to zakresy w tekście (nigdy innerHTML) ---
export function findMistakes(text, mistakes) {
  const ranges = [];
  for (const m of mistakes) {
    if (!m.pattern) continue;
    let re;
    try { re = new RegExp(m.pattern, 'gi'); } catch { continue; } // zły wzorzec w treści nie psuje ekranu
    let n = 0;
    for (const r of text.matchAll(re)) {
      if (r[0] && ++n <= 20) ranges.push({ start: r.index, end: r.index + r[0].length, m });
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const r of ranges) if (!out.length || r.start >= out[out.length - 1].end) out.push(r); // bez nakładających się
  return out;
}

function highlighted(text, ranges) {
  const nodes = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) nodes.push(text.slice(pos, r.start));
    nodes.push(el('mark', { class: 'wk-mark', title: `Możliwy błąd: ${r.m.why_pl}` }, text.slice(r.start, r.end)));
    pos = r.end;
  }
  if (pos < text.length) nodes.push(text.slice(pos));
  return nodes;
}

// --- Przybliżone dopasowanie zwrotu: słowa kluczowe (bez krótkich i pospolitych) sprowadzone do rdzenia ---
const STOP = new Set(['the', 'and', 'for', 'you', 'your', 'with', 'that', 'this', 'are', 'was', 'but', 'not', 'can', 'has', 'had', 'its', 'our', 'any', 'all', 'out', 'one', 'about', 'into', 'from', 'would', 'could']);
const stem = (w) => {
  const s = w.replace(/(ing|ers|er|ed|es|s)$/, '');
  return s.length >= 3 ? s : w;
};
const words = (t) => (t.toLowerCase().replaceAll('’', "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) || []).map((w) => w.replace(/'.*$/, ''));
export function usedPhrase(phrase, userText) {
  const keys = [...new Set(words(phrase.replace(/\.\.\.|…/g, ' ')).filter((w) => w.length >= 3 && !STOP.has(w)).map(stem))];
  if (!keys.length) return userText.toLowerCase().includes(phrase.toLowerCase().replace(/\.\.\.|…/g, '').trim());
  const have = new Set(words(userText).map(stem));
  return keys.filter((k) => have.has(k)).length >= Math.ceil(keys.length * 0.6);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* np. brak HTTPS - próbujemy starszej metody */ }
  const ta = el('textarea', { 'aria-hidden': 'true', tabindex: '-1', class: 'wk-offscreen' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* brak obsługi */ }
  ta.remove();
  return ok;
}

const dots = (n) => el('span', { class: 'wk-dots', role: 'img', 'aria-label': `Poziom ${n} z 3` },
  [1, 2, 3].map((i) => el('span', { class: i <= n ? 'on' : '', 'aria-hidden': 'true' })));

export default async function render(container, { api }) {
  if (!document.getElementById('work-css')) {
    document.head.append(el('link', { id: 'work-css', rel: 'stylesheet', href: '/screens/work.css' }));
  }
  let filter = 'all';
  let currentList = [];
  let openExercise = null;

  async function showList() {
    const { types, exercises } = await api('GET', '/api/work/exercises');
    const done = exercises.filter((x) => x.done).length;
    const visible = () => (filter === 'all' ? exercises : exercises.filter((x) => x.type === filter));
    const typeTitle = Object.fromEntries(types.map((t) => [t.id, t.title_pl]));
    const grid = el('ul', { class: 'wk-grid' });
    const chips = el('div', { class: 'wk-chips', role: 'group', 'aria-label': 'Typ ćwiczenia' });
    const randomBtn = el('button', { type: 'button', onclick: random }, '🎲 Losowe ćwiczenie');

    function open(x) {
      currentList = visible();
      showExercise(x);
    }
    function random() {
      const list = visible();
      const pool = list.filter((x) => !x.done);
      const from = pool.length ? pool : list;
      if (from.length) open(from[Math.floor(Math.random() * from.length)]);
    }
    function draw() {
      const chip = (id, label, count) => el('button', {
        type: 'button', class: 'wk-chip secondary', 'aria-pressed': String(filter === id),
        onclick: () => { filter = id; draw(); },
      }, label, ' ', el('small', {}, count));
      chips.replaceChildren(chip('all', 'Wszystkie', `${done}/${exercises.length}`),
        ...types.map((t) => chip(t.id, t.title_pl, `${t.done}/${t.total}`)));
      const list = visible();
      randomBtn.disabled = !list.length;
      grid.replaceChildren(...list.map((x) => el('li', {}, el('button', {
        type: 'button', class: 'wk-item secondary', onclick: () => open(x),
        'aria-label': `${x.title_pl}. ${typeTitle[x.type] || x.type}. Poziom ${x.difficulty} z 3.${x.done ? ' Zrobione.' : ''}`,
      },
      el('span', { class: 'wk-item-title' }, x.title_pl),
      el('span', { class: 'wk-item-meta' }, el('span', { class: 'muted' }, typeTitle[x.type] || x.type), dots(x.difficulty),
        x.done && el('span', { class: 'wk-done' }, '✓ zrobione'))))));
    }
    draw();
    container.replaceChildren(
      el('h1', {}, 'Codzienna praca'),
      el('p', { class: 'wk-counter' }, 'Zrobione: ', el('b', {}, `${done} / ${exercises.length}`)),
      exercises.length === 0
        ? el('p', { class: 'muted' }, 'Brak ćwiczeń.')
        : [el('p', { class: 'muted' }, 'Napisz własną wersję po angielsku, a potem porównaj ją ze wzorcem.'), chips,
          el('div', { class: 'wk-bar' }, randomBtn), grid],
    );
  }

  function showExercise(x, answer) {
    openExercise = x;
    const status = el('p', { class: 'wk-status', role: 'status', 'aria-live': 'polite' });
    const err = el('p', { class: 'wk-error', role: 'alert' });
    const ta = el('textarea', { id: 'wk-answer', class: 'wk-answer', lang: 'en', rows: 10, spellcheck: 'true', maxlength: 8000, placeholder: 'Write your version here...' });
    const wc = el('span', { class: 'wk-wc' });
    const upd = () => { wc.textContent = `Słów: ${countWords(ta.value)}`; };
    ta.addEventListener('input', () => { store.set(draftKey(x.id), ta.value); upd(); });

    ta.value = answer ?? store.get(draftKey(x.id)) ?? '';
    upd();
    if (answer === undefined && !ta.value) {
      // brak szkicu: pokaż ostatnią zapisaną wersję (błąd 404 = jeszcze nie było podejścia)
      api('GET', `/api/work/attempts/${encodeURIComponent(x.id)}`).then((a) => { if (!ta.value) { ta.value = a.answer; upd(); } }).catch(() => {});
    }

    const revealBtn = el('button', { type: 'button', onclick: reveal }, 'Pokaż wzorzec');
    const heading = el('h2', { tabindex: '-1', class: 'wk-step' }, 'Krok 1 z 2: Zadanie');
    const back = el('button', { type: 'button', class: 'secondary', onclick: showList, 'aria-label': 'Wróć do listy ćwiczeń' }, '← Lista');
    container.replaceChildren(el('div', { class: 'wk-view' },
      back,
      el('h1', {}, x.title_pl),
      heading,
      el('section', { class: 'card', 'aria-label': 'Scenariusz' }, el('p', { class: 'wk-scenario' }, x.scenario_pl)),
      x.context && el('section', { 'aria-label': 'Materiał do pracy (po angielsku)' },
        el('h3', {}, 'Materiał'),
        el('pre', { class: `wk-context${looksLikeCode(x.context) ? ' code' : ''}`, lang: 'en', tabindex: '0' }, x.context)),
      el('label', { for: 'wk-answer', class: 'wk-label' }, 'Twoja wersja (po angielsku)'),
      ta,
      el('div', { class: 'wk-row' }, wc, el('span', { class: 'muted' }, 'Szkic zapisuje się sam.')),
      err,
      el('div', { class: 'wk-actions' }, revealBtn),
      status));
    heading.focus();

    async function reveal() {
      if (revealBtn.disabled) return; // podwójne kliknięcie nie może zapisać dwa razy
      const text = ta.value;
      if (!text.trim()) {
        err.textContent = 'Najpierw wpisz własną wersję, potem pokażę wzorzec.';
        ta.focus();
        return;
      }
      err.textContent = '';
      revealBtn.disabled = true;
      let saveError = '';
      try { await api('PUT', `/api/work/attempts/${encodeURIComponent(x.id)}`, { answer: text }); store.del(draftKey(x.id)); } catch (e) { saveError = e.message; }
      api('POST', '/api/activity', { kind: 'work', units: 1 }).catch(() => {}); // błąd ignorujemy
      x.done = true;
      compare(text, saveError);
    }
  }

  function compare(text, saveError) {
    const x = openExercise;
    const ranges = findMistakes(text, x.mistakes_pl || []);
    const hits = [...new Map(ranges.map((r) => [r.m, r.m])).values()];
    const status = el('p', { class: 'wk-status', role: 'status', 'aria-live': 'polite' });
    const heading = el('h2', { tabindex: '-1', class: 'wk-step' }, 'Krok 2 z 2: Porównanie');

    const copyBtn = el('button', { type: 'button', class: 'secondary', onclick: async () => {
      status.textContent = (await copyText(x.model_answer)) ? 'Skopiowano wzorzec do schowka.' : 'Nie udało się skopiować. Zaznacz tekst i skopiuj ręcznie.';
    } }, '📋 Kopiuj wzorzec');
    const idx = currentList.findIndex((y) => y.id === x.id);
    const next = currentList.length > 1 ? currentList[(idx + 1) % currentList.length] : null;

    container.replaceChildren(el('div', { class: 'wk-view' },
      el('button', { type: 'button', class: 'secondary', onclick: showList, 'aria-label': 'Wróć do listy ćwiczeń' }, '← Lista'),
      el('h1', {}, x.title_pl),
      heading,
      saveError && el('p', { class: 'wk-error', role: 'alert' }, `Nie udało się zapisać Twojej wersji: ${saveError}. Porównanie działa, ale skopiuj swój tekst, jeśli chcesz go zachować.`),
      el('div', { class: 'wk-cols' },
        el('section', { class: 'card', 'aria-labelledby': 'wk-mine-h' },
          el('h3', { id: 'wk-mine-h' }, 'Twoja wersja'),
          el('div', { class: 'wk-text', lang: 'en' }, highlighted(text, ranges)),
          hits.length
            ? el('ul', { class: 'wk-hits' }, hits.map((m) => el('li', {}, el('b', {}, 'Możliwy błąd: '), `${m.why_pl} Lepiej: `, el('i', { lang: 'en' }, m.right))))
            : el('p', { class: 'muted' }, 'Nie znalazłem typowych błędów z tego ćwiczenia. Sprawdź jeszcze wzorzec i zwroty poniżej.')),
        el('section', { class: 'card', 'aria-labelledby': 'wk-model-h' },
          el('h3', { id: 'wk-model-h' }, 'Wzorzec'),
          el('div', { class: 'wk-text', lang: 'en' }, x.model_answer))),
      el('section', { 'aria-labelledby': 'wk-phr-h' },
        el('h3', { id: 'wk-phr-h' }, 'Przydatne zwroty'),
        el('ul', { class: 'wk-phrases' }, (x.key_phrases || []).map((k) => {
          const used = usedPhrase(k.phrase, text);
          return el('li', { class: 'card' },
            el('span', { class: `wk-badge ${used ? 'yes' : 'no'}` }, used ? '✓ użyłeś' : '○ nie użyłeś'),
            ' ', el('b', { lang: 'en' }, k.phrase), el('span', { class: 'muted' }, ` - ${k.meaning_pl}`));
        })),
        el('p', { class: 'muted wk-small' }, 'Dopasowanie jest przybliżone: szukam słów kluczowych, więc własne sformułowanie też może być dobre.')),
      el('section', { 'aria-labelledby': 'wk-mist-h' },
        el('h3', { id: 'wk-mist-h' }, 'Typowe błędy Polaków'),
        el('ul', { class: 'wk-mistakes' }, (x.mistakes_pl || []).map((m) => el('li', { class: 'card' },
          el('p', { lang: 'en' }, el('span', { class: 'wk-bad' }, '✗ '), m.wrong),
          el('p', { lang: 'en' }, el('span', { class: 'wk-good' }, '✓ '), m.right),
          el('p', { class: 'muted' }, m.why_pl))))),
      el('div', { class: 'wk-actions' },
        copyBtn,
        el('button', { type: 'button', class: 'secondary', onclick: () => showExercise(x, text) }, 'Spróbuj jeszcze raz'),
        next ? el('button', { type: 'button', onclick: () => showExercise(next) }, 'Następne ćwiczenie')
          : el('button', { type: 'button', onclick: showList }, 'Wróć do listy')),
      status));
    heading.focus();
  }

  await showList();
}
