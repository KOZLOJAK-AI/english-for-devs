const GRADES = [
  { id: 'again', label: 'Nie umiem' },
  { id: 'hard', label: 'Trudne' },
  { id: 'good', label: 'Dobrze' },
  { id: 'easy', label: 'Łatwe' },
];
const SESSION_LIMIT = 20;
const AGAIN_GAP = 4; // "Nie umiem" wraca po tylu innych kartach

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* tryb prywatny */ } },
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

const fmtDays = (d) => (d === 0 ? 'teraz' : d < 30 ? `${d} d` : d < 365 ? `${Math.round(d / 30)} mies.` : '1 rok');

// --- Odsłuch: głos przeglądarki, bez zewnętrznych usług ---
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().map((v) => [v, (v.lang || '').replace('_', '-').toLowerCase()]);
  voice = (vs.find(([, l]) => l === 'en-us') || vs.find(([, l]) => l.startsWith('en')) || [])[0] ?? null;
}
if (canSpeak) {
  pickVoice();
  speechSynthesis.addEventListener('voiceschanged', pickVoice); // lista głosów bywa ładowana później
}
function speak(text, slow) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  u.rate = slow ? 0.8 : 1;
  speechSynthesis.speak(u);
}

export default async function render(container, { api }) {
  let stopKeys = () => {};

  async function showList() {
    stopKeys();
    const cats = await api('GET', '/api/flashcards/categories');
    const sum = (k) => cats.reduce((n, c) => n + c[k], 0);
    const tile = (id, title, desc, c, btnLabel) => el('section', { class: 'card fc-tile' },
      el('h2', {}, title),
      desc && el('p', { class: 'muted' }, desc),
      el('p', { class: 'fc-counts' },
        el('span', {}, 'do powtórki ', el('b', {}, c.due)),
        el('span', {}, 'nowe ', el('b', {}, c.new)),
        el('span', {}, 'opanowane ', el('b', {}, c.learned))),
      c.total > 0
        ? el('button', { type: 'button', 'aria-label': `${btnLabel}: ${title}`, onclick: () => start(id) }, btnLabel)
        : el('button', { type: 'button', disabled: true, 'aria-label': `${title}: wkrótce` }, 'Wkrótce'));
    const status = el('p', { class: 'muted', role: 'status' });
    async function start(id) {
      try {
        const { cards } = await api('GET', `/api/flashcards/session?category=${encodeURIComponent(id)}&limit=${SESSION_LIMIT}`);
        study(cards);
      } catch (e) {
        status.textContent = `Nie udało się zacząć sesji: ${e.message}`;
      }
    }
    const total = cats.reduce((n, c) => n + c.total, 0);
    container.replaceChildren(
      el('h1', {}, 'Fiszki'),
      total === 0 ? el('p', { class: 'muted' }, 'Brak fiszek') : el('div', { class: 'fc-grid' },
        tile('all', 'Wszystkie kategorie', '', { due: sum('due'), new: sum('new'), learned: sum('learned'), total }, 'Ucz się'),
        cats.map((c) => tile(c.id, c.title_pl, c.description_pl, c, 'Ucz się'))),
      status,
    );
  }

  function study(cards) {
    stopKeys();
    const queue = cards.slice();
    const total = cards.length;
    const finished = new Set();
    const struggled = new Set();
    let revealed = false;
    let busy = false;
    let slow = store.get('efd-slow') === '1';

    if (!total) {
      container.replaceChildren(el('h1', {}, 'Fiszki'), el('p', {}, 'Na dziś nic do nauki. Wróć jutro albo wybierz inną kategorię.'),
        el('button', { type: 'button', onclick: showList }, 'Wróć do listy'));
      return;
    }

    const speakBtn = (what, getText) => canSpeak && el('button', {
      type: 'button', class: 'secondary fc-speak', 'aria-label': `Odsłuchaj: ${what}`,
      onclick: (e) => { e.stopPropagation(); speak(getText(), slow); },
    }, '🔊');

    const counter = el('span', { class: 'fc-counter' });
    const fill = el('div');
    const bar = el('div', { class: 'fc-progress', role: 'progressbar', 'aria-label': 'Postęp sesji', 'aria-valuemin': 0, 'aria-valuemax': total }, fill);
    const term = el('h2', { class: 'fc-term', lang: 'en' });
    const answer = el('div', { class: 'fc-answer', 'aria-live': 'polite' });
    const errBox = el('p', { class: 'fc-error', role: 'alert' });
    const actions = el('div', { class: 'fc-actions' });
    const slowBtn = canSpeak && el('button', {
      type: 'button', class: 'secondary fc-slow', 'aria-pressed': String(slow), 'aria-label': 'Wolne tempo odsłuchu',
      onclick: () => { slow = !slow; store.set('efd-slow', slow ? '1' : '0'); slowBtn.setAttribute('aria-pressed', String(slow)); },
    }, '🐢 wolno');
    const hint = !canSpeak && !store.get('efd-tts-note') && el('p', { class: 'muted fc-hint' }, 'Ta przeglądarka nie umie czytać na głos, więc przycisków odsłuchu nie ma.');
    if (hint) store.set('efd-tts-note', '1');

    const cardEl = el('div', { class: 'card fc-card', onclick: (e) => { if (!e.target.closest('button')) reveal(); } },
      el('div', { class: 'fc-body' }, term, speakBtn('termin', () => queue[0].term), answer));
    const root = el('div', { class: 'study' },
      el('div', { class: 'fc-head' },
        el('button', { type: 'button', class: 'secondary', 'aria-label': 'Zakończ naukę i wróć do listy', onclick: showList }, '← Lista'),
        slowBtn, counter),
      bar, hint, cardEl, errBox, actions);
    container.replaceChildren(root);

    function show() {
      revealed = false;
      const c = queue[0];
      counter.textContent = `${finished.size + 1} / ${total}`;
      fill.style.width = `${(finished.size / total) * 100}%`;
      bar.setAttribute('aria-valuenow', finished.size);
      term.textContent = c.term;
      answer.replaceChildren();
      errBox.textContent = '';
      actions.replaceChildren(el('button', { type: 'button', class: 'fc-reveal', 'aria-label': 'Pokaż odpowiedź (spacja)', onclick: reveal }, 'Pokaż odpowiedź'));
    }

    function reveal() {
      if (revealed || busy) return;
      revealed = true;
      const c = queue[0];
      answer.replaceChildren(...[
        el('p', { class: 'fc-meaning' }, c.meaning_pl),
        el('div', { class: 'fc-example' }, el('p', { lang: 'en' }, c.example), speakBtn('przykładowe zdanie', () => c.example)),
        c.example_pl && el('p', { class: 'muted' }, c.example_pl),
        c.note_pl && el('p', { class: 'fc-note' }, '💡 ', c.note_pl),
      ].filter(Boolean));
      actions.replaceChildren(...GRADES.map((g, i) => {
        const when = fmtDays(c.previews?.[g.id] ?? 0);
        return el('button', {
          type: 'button', class: `fc-grade fc-${g.id}`, onclick: () => grade(g.id),
          'aria-label': `${g.label}, wróci: ${when === 'teraz' ? 'jeszcze w tej sesji' : `za ${when}`}. Skrót: ${i + 1}`,
        }, el('span', {}, g.label), el('small', {}, when));
      }));
    }

    async function grade(id) {
      if (!revealed || busy) return;
      busy = true;
      actions.setAttribute('aria-busy', 'true');
      const c = queue[0];
      let res;
      try {
        res = await api('POST', '/api/flashcards/review', { cardId: c.id, grade: id });
      } catch (e) {
        busy = false;
        actions.removeAttribute('aria-busy');
        errBox.textContent = `Nie udało się zapisać oceny: ${e.message}. Spróbuj jeszcze raz.`;
        return;
      }
      api('POST', '/api/activity', { kind: 'flashcard', units: 1 }).catch(() => {}); // moduł postępu może jeszcze nie istnieć
      busy = false;
      actions.removeAttribute('aria-busy');
      queue.shift();
      if (id === 'again') {
        struggled.add(c.id);
        c.previews = res.previews ?? c.previews; // stan karty się zmienił, więc podgląd odstępów też
        queue.splice(Math.min(queue.length, AGAIN_GAP), 0, c);
      } else {
        finished.add(c.id);
      }
      if (queue.length) show(); else finish();
    }

    function finish() {
      stopKeys();
      const h = el('h1', { tabindex: '-1' }, 'Koniec sesji 🎉');
      container.replaceChildren(h,
        el('div', { class: 'card fc-summary' },
          el('p', {}, 'Przerobione karty: ', el('b', {}, total)),
          el('p', {}, '„Nie umiem”: ', el('b', {}, struggled.size))),
        el('button', { type: 'button', onclick: showList }, 'Wróć do listy'));
      h.focus();
    }

    function onKey(e) {
      if (!root.isConnected) return stopKeys(); // użytkownik przeszedł do innego ekranu
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onControl = e.target instanceof Element && e.target.closest('button, a, input, select, textarea');
      if (e.key === ' ' && !onControl) { e.preventDefault(); reveal(); }
      else if (/^[1-4]$/.test(e.key)) grade(GRADES[Number(e.key) - 1].id);
    }
    document.addEventListener('keydown', onKey);
    stopKeys = () => {
      document.removeEventListener('keydown', onKey);
      if (canSpeak) speechSynthesis.cancel();
      stopKeys = () => {};
    };
    show();
  }

  await showList();
}
