// Ekran „Rozmowy rekrutacyjne": lista pytań -> odpowiedź po angielsku -> porównanie ze wzorcem.
// Stan (lista / pytanie) trzyma sam ekran, bo router nie obsługuje podścieżek.

const STAR_LABELS = [
  ['situation', 'S - Sytuacja'],
  ['task', 'T - Zadanie'],
  ['action', 'A - Działanie'],
  ['result', 'R - Rezultat'],
];
const CSS_HREF = '/screens/interview.css';

// --- Dopasowanie zwrotów (czysta funkcja, używa jej też test treści) ---
// Reguła: z zwrotu bierzemy słowa kluczowe (bez małych słówek, przyimków i zaimków, bez znaków "...").
// Każde słowo skracamy do pierwszych 4 liter (work = working = worked). Zwrot uznajemy za użyty,
// gdy w tekście jest co najmniej 2/3 jego słów kluczowych. Wielkość liter i interpunkcja nie mają znaczenia.
const STOP = new Set(('a an the to of in on at for with and or but if is are was were be been being am i my me we our us you your it its '
  + 'that this these those as by from up so do does did have has had would will can could about into than then too also just not no').split(' '));
const norm = (w) => w.replace(/n't$|'(s|re|ve|ll|d|m)$/, '');
const words = (s) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/).filter(Boolean).map(norm).filter(Boolean);
const stem = (w) => w.slice(0, 4);

export function phraseKeys(phrase) {
  const all = words(phrase);
  const keys = all.filter((w) => !STOP.has(w));
  return [...new Set((keys.length ? keys : all).map(stem))];
}

export function phraseUsed(phrase, text) {
  const keys = phraseKeys(phrase);
  if (!keys.length) return false;
  const have = new Set(words(text).map(stem));
  return keys.filter((k) => have.has(k)).length >= Math.ceil((keys.length * 2) / 3);
}

export const countWords = (s) => s.trim().split(/\s+/).filter(Boolean).length;

// --- Pomocniki ---
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* tryb prywatny */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* tryb prywatny */ } },
};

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

// --- Odsłuch: głos przeglądarki (jak w fiszkach), bez zewnętrznych usług ---
const canSpeak = 'speechSynthesis' in globalThis && 'SpeechSynthesisUtterance' in globalThis;
let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().map((v) => [v, (v.lang || '').replace('_', '-').toLowerCase()]);
  voice = (vs.find(([, l]) => l === 'en-us') || vs.find(([, l]) => l.startsWith('en')) || [])[0] ?? null;
}
if (canSpeak) {
  pickVoice();
  speechSynthesis.addEventListener('voiceschanged', pickVoice);
}
function speak(text) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

// Arkusz stylów ekranu doklejamy sami (nie ruszamy wspólnego style.css) i czekamy, żeby nie błysnął surowy HTML.
function loadCss() {
  if (document.querySelector(`link[href="${CSS_HREF}"]`)) return Promise.resolve();
  return new Promise((resolve) => {
    const link = el('link', { rel: 'stylesheet', href: CSS_HREF, onload: resolve, onerror: resolve });
    document.head.append(link);
    setTimeout(resolve, 2000);
  });
}

export default async function render(container, { api }) {
  await loadCss();
  if (canSpeak) addEventListener('hashchange', () => speechSynthesis.cancel(), { once: true });
  let category = 'all';

  const speakBtn = (what, text) => canSpeak && el('button', {
    type: 'button', class: 'secondary iv-speak', 'aria-label': `Odsłuchaj: ${what}`, onclick: () => speak(text),
  }, '🔊', el('span', { class: 'iv-speak-label' }, ' Odsłuchaj'));

  // ---------- Lista ----------
  async function showList() {
    if (canSpeak) speechSynthesis.cancel();
    const { categories, questions } = await api('GET', '/api/interview/questions');
    const answered = questions.filter((q) => q.answered).length;
    if (category !== 'all' && !categories.some((c) => c.id === category)) category = 'all';
    const visible = () => questions.filter((q) => category === 'all' || q.category === category);
    const catTitle = Object.fromEntries(categories.map((c) => [c.id, c.title_pl]));

    const chips = el('div', { class: 'iv-chips', role: 'group', 'aria-label': 'Kategoria pytań' });
    const list = el('ul', { class: 'iv-list' });
    const draw = () => {
      chips.replaceChildren(...[{ id: 'all', title_pl: 'Wszystkie', total: questions.length, answered }, ...categories].map((c) => el('button', {
        type: 'button', class: 'secondary iv-chip', 'aria-pressed': String(c.id === category),
        onclick: () => { category = c.id; draw(); },
      }, `${c.title_pl} (${c.answered}/${c.total})`)));
      const items = visible();
      list.replaceChildren(...items.map((q) => el('li', {}, el('button', { type: 'button', class: 'iv-q secondary', onclick: () => openQuestion(q, items) },
        el('span', { class: 'iv-q-text', lang: 'en' }, q.question),
        el('span', { class: q.answered ? 'iv-badge iv-ok' : 'iv-badge' }, q.answered ? '✓ odpowiedziano' : 'nowe'),
        category === 'all' && el('span', { class: 'iv-q-cat muted' }, catTitle[q.category] || q.category)))));
      if (!items.length) list.replaceChildren(el('li', { class: 'muted' }, 'Brak pytań w tej kategorii'));
    };

    const randomQ = () => {
      const items = visible();
      const fresh = items.filter((q) => !q.answered);
      const pool = fresh.length ? fresh : items;
      if (pool.length) openQuestion(pool[Math.floor(Math.random() * pool.length)], items);
    };

    container.replaceChildren(
      el('h1', {}, 'Rozmowy rekrutacyjne'),
      questions.length === 0
        ? el('p', { class: 'muted' }, 'Brak pytań')
        : el('div', {},
          el('p', { class: 'iv-counter', role: 'status' }, el('b', {}, `${answered} / ${questions.length}`), ' pytań przećwiczonych'),
          el('p', { class: 'muted' }, 'Odpowiadaj po angielsku, a potem porównaj się ze wzorcem. Losowe pytanie wybiera najpierw te, których jeszcze nie ćwiczyłeś.'),
          chips,
          el('button', { type: 'button', class: 'iv-random', onclick: randomQ }, '🎲 Losowe pytanie'),
          list),
    );
    if (questions.length) draw();
  }

  // ---------- Pytanie ----------
  async function openQuestion(q, items) {
    if (canSpeak) speechSynthesis.cancel();
    const KEY = `efd-iv-draft-${q.id}`;
    let saved = null;
    try { saved = (await api('GET', `/api/interview/answers/${encodeURIComponent(q.id)}`)).answer; } catch { /* brak odpowiedzi (404) albo sieć */ }
    const draft = store.get(KEY);
    let counted = false; // jednostka do celu dziennego tylko raz na wejście w pytanie

    const next = () => items[(Math.max(0, items.findIndex((x) => x.id === q.id)) + 1) % items.length];
    const title = el('h1', { class: 'iv-title', tabindex: '-1', lang: 'en' }, q.question);
    const taId = `iv-answer-${q.id}`;
    const ta = el('textarea', { id: taId, class: 'iv-textarea', rows: '9', maxlength: '5000', lang: 'en', spellcheck: 'true', autocapitalize: 'sentences', 'aria-describedby': `${taId}-count` });
    ta.value = draft ?? saved ?? '';
    const count = el('p', { id: `${taId}-count`, class: 'iv-wordcount muted' });
    const err = el('p', { class: 'iv-error', role: 'alert' });
    const status = el('p', { class: 'iv-status', role: 'status' });
    const updateCount = () => { count.textContent = `Słów: ${countWords(ta.value)}`; };
    ta.addEventListener('input', () => { updateCount(); if (ta.value) store.set(KEY, ta.value); else store.del(KEY); });
    updateCount();

    const compareBtn = el('button', { type: 'button', class: 'iv-compare', onclick: compare }, 'Porównaj ze wzorcem');
    const form = el('div', { class: 'iv-form' },
      el('label', { for: taId, class: 'iv-label' }, 'Twoja odpowiedź (po angielsku)'),
      saved != null && draft == null && el('p', { class: 'muted iv-note' }, 'Wczytano Twoją poprzednią odpowiedź - możesz ją poprawić.'),
      ta, count, err, compareBtn);
    const result = el('div', { class: 'iv-result', hidden: true });

    container.replaceChildren(el('div', { class: 'iv-view' },
      el('div', { class: 'iv-head' },
        el('button', { type: 'button', class: 'secondary', 'aria-label': 'Wróć do listy pytań', onclick: showList }, '← Lista'),
        el('span', { class: 'iv-badge' }, `${items.findIndex((x) => x.id === q.id) + 1} / ${items.length}`)),
      el('div', { class: 'iv-qrow' }, title, speakBtn('pytanie', q.question)),
      el('p', { class: 'iv-hint' }, el('b', {}, 'Wskazówka: '), q.hint_pl),
      form, status, result));

    async function compare() {
      const text = ta.value.trim();
      err.textContent = '';
      if (!text) { err.textContent = 'Najpierw wpisz swoją odpowiedź.'; ta.focus(); return; }
      compareBtn.disabled = true;
      let res;
      try {
        res = await api('PUT', `/api/interview/answers/${encodeURIComponent(q.id)}`, { answer: text });
      } catch (e) {
        err.textContent = `Nie udało się zapisać odpowiedzi: ${e.message}. Szkic zostaje w polu, spróbuj jeszcze raz.`;
        compareBtn.disabled = false;
        return;
      }
      store.del(KEY);
      q.answered = true;
      if (!counted) { counted = true; api('POST', '/api/activity', { kind: 'interview', units: 1 }).catch(() => {}); }
      compareBtn.disabled = false;
      showResult(text, res.attempts);
    }

    function showResult(text, attempts) {
      const used = q.useful_phrases.map((p) => ({ ...p, used: phraseUsed(p.phrase, text) }));
      const usedCount = used.filter((p) => p.used).length;
      const model = q.star
        ? el('div', { class: 'iv-star' }, STAR_LABELS.map(([k, label]) => el('div', {}, el('h3', {}, label), el('p', { lang: 'en' }, q.star[k]))))
        : el('p', { class: 'iv-text', lang: 'en' }, q.model_answer);
      result.replaceChildren(
        el('h2', { class: 'iv-result-title', tabindex: '-1' }, 'Porównanie'),
        el('div', { class: 'iv-cols' },
          el('section', { class: 'iv-card', 'aria-labelledby': 'iv-mine' },
            el('h3', { id: 'iv-mine' }, 'Twoja odpowiedź'),
            el('p', { class: 'iv-text', lang: 'en' }, text),
            el('p', { class: 'muted' }, `Słów: ${countWords(text)} · próba ${attempts}`)),
          el('section', { class: 'iv-card', 'aria-labelledby': 'iv-model' },
            el('h3', { id: 'iv-model' }, 'Wzorzec'),
            model,
            el('p', { class: 'muted' }, `Słów: ${countWords(q.model_answer)}`),
            speakBtn('wzorcowa odpowiedź', q.model_answer))),
        el('section', { class: 'iv-card' },
          el('h2', {}, 'Przydatne zwroty'),
          el('p', { class: 'iv-score' }, `Użyto ${usedCount} z ${used.length}`),
          el('ul', { class: 'iv-phrases' }, used.map((p) => el('li', {},
            el('span', { class: p.used ? 'iv-badge iv-ok' : 'iv-badge' }, p.used ? '✓ użyto' : '✗ nie użyto'),
            el('div', {}, el('b', { lang: 'en' }, p.phrase), el('div', { class: 'muted' }, p.meaning_pl)))))),
        q.mistakes_pl?.length > 0 && el('section', { class: 'iv-card' },
          el('h2', {}, 'Typowe błędy Polaków'),
          q.mistakes_pl.map((m) => el('div', { class: 'iv-mistake' },
            el('p', { class: 'iv-wrong', lang: 'en' }, el('span', { class: 'iv-tag' }, '✗ Źle: '), m.wrong),
            el('p', { class: 'iv-right', lang: 'en' }, el('span', { class: 'iv-tag' }, '✓ Dobrze: '), m.right),
            el('p', { class: 'muted' }, m.why_pl)))),
        el('section', { class: 'iv-card' }, el('h2', {}, 'Wskazówka'), el('p', {}, q.tips_pl)),
        el('div', { class: 'iv-actions' },
          el('button', { type: 'button', class: 'secondary', onclick: retry }, 'Spróbuj jeszcze raz'),
          el('button', { type: 'button', onclick: () => openQuestion(next(), items) }, 'Następne pytanie')),
      );
      status.textContent = `Porównanie gotowe. Użyto ${usedCount} z ${used.length} zwrotów.`;
      form.hidden = true;
      result.hidden = false;
      result.querySelector('.iv-result-title').focus();
    }

    function retry() {
      store.set(KEY, ta.value); // szkic wraca, więc nic się nie zgubi
      status.textContent = '';
      result.hidden = true;
      form.hidden = false;
      ta.focus();
    }
  }

  await showList();
}
