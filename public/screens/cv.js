// Ekran „CV i LinkedIn": szablony z polami -> podgląd na żywo -> kopiowanie, plus czasowniki akcji, „słabo -> mocno" i typowe błędy.
// Stan (lista / szablon / narzędzie) trzyma sam ekran, bo router nie obsługuje podścieżek.

import { fillParts, fillText } from './cv-fill.js';

const CSS_HREF = '/screens/cv.css';
const SAVE_DELAY = 800;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false)); // stringi stają się węzłami tekstowymi (bez innerHTML)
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

// Kopiowanie: Clipboard API działa tylko w bezpiecznym kontekście (https/localhost), a przez Tailscale po http bywa niedostępne.
async function copyText(text) {
  try {
    if (globalThis.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* przechodzimy do awaryjnego kopiowania */ }
  const ta = el('textarea', { readonly: true, 'aria-hidden': 'true', tabindex: '-1', class: 'cv-offscreen' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length); // iOS wymaga jawnego zakresu
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* brak wsparcia */ }
  ta.remove();
  return ok;
}

const emptyMsg = (n) => {
  const w = n === 1 ? 'pole jest puste' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'pola są puste' : 'pól jest pustych';
  return `${n} ${w}`;
};

// Arkusz stylów ekranu doklejamy sami (nie ruszamy wspólnego style.css) i czekamy, żeby nie błysnął surowy HTML.
function loadCss() {
  if (document.querySelector(`link[href="${CSS_HREF}"]`)) return Promise.resolve();
  return new Promise((resolve) => {
    document.head.append(el('link', { rel: 'stylesheet', href: CSS_HREF, onload: resolve, onerror: resolve }));
    setTimeout(resolve, 2000);
  });
}

export default async function render(container, { api }) {
  await loadCss();
  const { sections, templates, action_verbs, bullet_upgrades, cv_mistakes_pl, drafts } = await api('GET', '/api/cv/content');
  let sectionId = sections[0]?.id;
  const counted = new Set(); // jednostka do celu dziennego najwyżej raz na szablon na wejście w ekran
  const unsaved = new Set(); // szablony, których szkic nie dotarł jeszcze do serwera (w trakcie zapisu albo błąd sieci)
  let chain = Promise.resolve(); // zapisy idą jednym łańcuchem, więc starszy zapis nie nadpisze nowszego
  let flush = () => {}; // zapisuje niezapisany szkic otwartego szablonu przy wyjściu z widoku
  // Zamknięcie karty lub schowanie aplikacji też zapisuje szkic (fetch przy zamykaniu karty może nie zdążyć - wtedy został autozapis).
  const onHide = () => flush();
  const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
  addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onVisibility);
  addEventListener('hashchange', () => {
    flush();
    if (canSpeak) speechSynthesis.cancel();
    removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onVisibility);
  }, { once: true });

  const speakBtn = (what, text) => canSpeak && el('button', {
    type: 'button', class: 'secondary cv-speak', 'aria-label': `Odsłuchaj: ${what}`, onclick: () => speak(typeof text === 'function' ? text() : text),
  }, '🔊', el('span', { class: 'cv-speak-label' }, ' Odsłuchaj'));

  // Wspólna rama widoku: przycisk powrotu, nagłówek (dostaje fokus, żeby czytnik ekranu wiedział, że widok się zmienił).
  function view(title, ...nodes) {
    flush(); flush = () => {};
    if (canSpeak) speechSynthesis.cancel();
    const h1 = el('h1', { class: 'cv-title', tabindex: '-1' }, title);
    container.replaceChildren(el('div', { class: 'cv-view' },
      title !== 'CV i LinkedIn' && el('button', { type: 'button', class: 'secondary cv-back', 'aria-label': 'Wróć do listy szablonów', onclick: showHome }, '← CV i LinkedIn'),
      h1, ...nodes));
    if (title !== 'CV i LinkedIn') h1.focus();
  }

  // ---------- Lista szablonów ----------
  function showHome() {
    if (!templates.length) { view('CV i LinkedIn', el('p', { class: 'muted' }, 'Brak treści')); return; }
    const chips = el('div', { class: 'cv-chips', role: 'group', 'aria-label': 'Sekcja CV' });
    const desc = el('p', { class: 'muted' });
    const list = el('ul', { class: 'cv-list' });
    const draw = () => {
      chips.replaceChildren(...sections.map((s) => el('button', {
        type: 'button', class: 'secondary cv-chip', 'aria-pressed': String(s.id === sectionId),
        onclick: () => { sectionId = s.id; draw(); },
      }, `${s.title_pl} (${s.total})`)));
      desc.textContent = sections.find((s) => s.id === sectionId)?.description_pl ?? '';
      list.replaceChildren(...templates.filter((t) => t.section === sectionId).map((t) => el('li', {},
        el('button', { type: 'button', class: 'secondary cv-item', onclick: () => showTemplate(t) },
          el('span', { class: 'cv-item-title' }, t.title_pl),
          drafts[t.id] && (unsaved.has(t.id) ? el('span', { class: 'cv-badge cv-badge-warn' }, 'niezapisany') : el('span', { class: 'cv-badge' }, 'szkic')),
          el('span', { class: 'cv-item-use muted' }, t.use_pl)))));
    };
    const tool = (label, n, fn) => el('li', {}, el('button', { type: 'button', class: 'secondary cv-tool', onclick: fn }, el('b', {}, label), el('span', { class: 'muted' }, `${n} pozycji`)));
    view('CV i LinkedIn',
      el('p', { class: 'muted' }, 'Wybierz wzór, uzupełnij pola po angielsku, skopiuj gotowy tekst. Zmienione szkice zapisują się same.'),
      chips, desc, list,
      el('h2', { class: 'cv-h2' }, 'Narzędzia'),
      el('ul', { class: 'cv-tools' },
        tool('Czasowniki akcji', action_verbs.length, showVerbs),
        tool('Słabo → mocno', bullet_upgrades.length, showUpgrades),
        tool('Typowe błędy w CV', cv_mistakes_pl.length, showMistakes)));
    draw();
    chain.then(draw); // po zakończeniu zapisów odśwież znaczki („niezapisany" -> „szkic")
  }

  // ---------- Szablon ----------
  function showTemplate(t) {
    const values = Object.fromEntries(t.fields.filter((f) => typeof drafts[t.id]?.[f.key] === 'string').map((f) => [f.key, drafts[t.id][f.key]]));
    const filled = () => t.fields.filter((f) => values[f.key]?.trim());
    let timer = null;
    let dirty = unsaved.has(t.id); // po nieudanym zapisie kolejne wyjście z szablonu próbuje jeszcze raz

    const status = el('p', { class: 'cv-status', role: 'status' });
    const preview = el('div', { class: 'cv-preview', lang: 'en', id: `cv-preview-${t.id}` });
    const counter = el('p', { class: 'cv-counter muted' });
    const warn = el('p', { class: 'cv-warn', role: 'status' });

    const unit = () => { // jednostka do celu dziennego, gdy coś wypełniono
      if (counted.has(t.id) || !filled().length) return;
      counted.add(t.id);
      api('POST', '/api/activity', { kind: 'cv', units: 1 }).catch(() => {});
    };

    function persist() {
      clearTimeout(timer);
      timer = null;
      dirty = false;
      const snapshot = Object.fromEntries(filled().map((f) => [f.key, values[f.key]]));
      const empty = !Object.keys(snapshot).length;
      if (empty) delete drafts[t.id]; else drafts[t.id] = snapshot;
      unsaved.add(t.id);
      chain = chain.then(() => (empty ? api('DELETE', `/api/cv/drafts/${encodeURIComponent(t.id)}`) : api('PUT', `/api/cv/drafts/${encodeURIComponent(t.id)}`, { values: snapshot })))
        .then(() => { unsaved.delete(t.id); status.textContent = empty ? 'Szkic usunięty.' : 'Szkic zapisany ✓'; if (!empty) unit(); return true; },
          (e) => { dirty = true; status.textContent = `Szkic niezapisany: ${e.message}. Spróbuję ponownie przy kolejnej zmianie, zapisie lub wyjściu.`; return false; });
      return chain;
    }
    const draw = () => {
      preview.replaceChildren(...fillParts(t.text, values).map((p) => (p.empty ? el('mark', { class: 'cv-empty' }, p.text) : p.text)));
      const n = fillText(t.text, values).length;
      const over = t.max_chars && n > t.max_chars;
      counter.textContent = t.max_chars ? `Znaków: ${n} / ${t.max_chars}` : `Znaków: ${n}`;
      counter.classList.toggle('cv-over', !!over);
      warn.textContent = over ? `Za długo - skróć tekst do ${t.max_chars} znaków.` : '';
    };

    const fieldNodes = t.fields.map((f) => {
      const id = `cv-f-${t.id}-${f.key}`;
      const attrs = { id, class: 'cv-input', lang: 'en', maxlength: '500', autocomplete: 'off', placeholder: f.example, spellcheck: 'true' };
      const control = f.example.length > 40
        ? el('textarea', { ...attrs, rows: '2' })
        : el('input', { ...attrs, type: 'text' });
      control.value = values[f.key] ?? '';
      control.addEventListener('input', () => {
        values[f.key] = control.value;
        dirty = true;
        clearTimeout(timer);
        timer = setTimeout(persist, SAVE_DELAY);
        draw();
      });
      return el('div', { class: 'cv-field' }, el('label', { for: id }, f.label_pl), control);
    });

    async function copy(btn) {
      const text = fillText(t.text, values);
      const missing = t.fields.length - filled().length;
      if (await copyText(text)) {
        status.textContent = `Skopiowano do schowka.${missing ? ` Uwaga: ${emptyMsg(missing)} - w tekście zostały jako [klucz].` : ''}`;
        unit();
      } else {
        const range = document.createRange();
        range.selectNodeContents(preview);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        status.textContent = 'Nie udało się skopiować automatycznie. Tekst jest zaznaczony - skopiuj go ręcznie (Ctrl+C albo przytrzymaj i wybierz „Kopiuj").';
      }
      btn.focus({ preventScroll: true });
    }

    async function save() {
      if (!filled().length) { status.textContent = 'Najpierw uzupełnij przynajmniej jedno pole.'; return; }
      status.textContent = 'Zapisuję…';
      await persist();
    }

    function clear() {
      if (filled().length && !confirm('Wyczyścić wszystkie pola i usunąć szkic?')) return;
      for (const f of t.fields) values[f.key] = '';
      fieldNodes.forEach((n) => { n.querySelector('.cv-input').value = ''; });
      persist();
      draw();
    }

    const copyBtn = el('button', { type: 'button', class: 'cv-copy', onclick: () => copy(copyBtn) }, 'Kopiuj');
    view(t.title_pl,
      el('p', { class: 'cv-use' }, el('b', {}, 'Kiedy użyć: '), t.use_pl),
      el('div', { class: 'cv-cols' },
        el('section', { class: 'cv-card', 'aria-label': 'Pola do uzupełnienia' },
          el('h2', { class: 'cv-h2' }, 'Uzupełnij pola'),
          el('p', { class: 'muted cv-hint' }, 'Szare przykłady to podpowiedzi po angielsku - wpisz własne dane.'),
          ...fieldNodes),
        el('section', { class: 'cv-card cv-sticky', 'aria-label': 'Podgląd' },
          el('h2', { class: 'cv-h2' }, 'Podgląd'),
          preview, counter, warn,
          el('div', { class: 'cv-actions' },
            copyBtn,
            el('button', { type: 'button', class: 'secondary', onclick: save }, 'Zapisz szkic'),
            el('button', { type: 'button', class: 'secondary', onclick: clear }, 'Wyczyść'),
            speakBtn('podgląd tekstu', () => fillParts(t.text, values).map((p) => (p.empty ? '…' : p.text)).join(''))),
          status)),
      el('section', { class: 'cv-card' },
        el('h2', { class: 'cv-h2' }, 'Przydatne zwroty'),
        el('ul', { class: 'cv-phrases' }, t.phrases.map((p) => el('li', {}, el('b', { lang: 'en' }, p.phrase), el('div', { class: 'muted' }, p.meaning_pl))))),
      el('section', { class: 'cv-card' }, el('h2', { class: 'cv-h2' }, 'Wskazówka'), el('p', {}, t.tips_pl)));
    draw();
    flush = () => { if (dirty) persist(); }; // po view(), bo view() zeruje flush poprzedniego widoku
  }

  // ---------- Czasowniki akcji ----------
  function showVerbs() {
    const q = el('input', { id: 'cv-verb-q', class: 'cv-input', type: 'search', autocomplete: 'off', placeholder: 'np. migrated albo „zoptymalizowałem"' });
    const count = el('p', { class: 'muted', role: 'status' });
    const list = el('ul', { class: 'cv-cards' });
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const items = action_verbs.filter((v) => !s || `${v.verb} ${v.meaning_pl} ${v.example}`.toLowerCase().includes(s));
      count.textContent = `Pokazano ${items.length} z ${action_verbs.length}`;
      list.replaceChildren(...items.map((v) => el('li', { class: 'cv-card' },
        el('div', { class: 'cv-row' }, el('div', {}, el('b', { class: 'cv-verb', lang: 'en' }, v.verb), el('div', { class: 'muted' }, v.meaning_pl)), speakBtn(v.example, v.example)),
        el('p', { lang: 'en', class: 'cv-example' }, v.example))));
      if (!items.length) list.replaceChildren(el('li', { class: 'muted' }, 'Nic nie pasuje do wyszukiwania'));
    };
    q.addEventListener('input', draw);
    view('Czasowniki akcji',
      el('p', { class: 'muted' }, 'Zaczynaj punkty w CV od czasownika w czasie przeszłym (w obecnej pracy - w teraźniejszym, np. „Build”).'),
      el('label', { for: 'cv-verb-q', class: 'cv-label' }, 'Szukaj'), q, count, list);
    draw();
  }

  // ---------- Słabo -> mocno ----------
  function showUpgrades() {
    view('Słabo → mocno',
      el('p', { class: 'muted' }, 'Te same fakty, inaczej zapisane. Mocna wersja ma czasownik akcji, konkret i liczbę.'),
      el('ul', { class: 'cv-cards' }, bullet_upgrades.map((u) => el('li', { class: 'cv-card' },
        el('p', { class: 'cv-weak', lang: 'en' }, el('span', { class: 'cv-tag' }, '✗ Słabo: '), u.weak),
        el('div', { class: 'cv-row' }, el('p', { class: 'cv-strong', lang: 'en' }, el('span', { class: 'cv-tag' }, '✓ Mocno: '), u.strong), speakBtn('mocna wersja', u.strong)),
        el('p', { class: 'muted' }, u.why_pl)))));
  }

  // ---------- Typowe błędy ----------
  function showMistakes() {
    view('Typowe błędy w CV',
      el('ul', { class: 'cv-cards' }, cv_mistakes_pl.map((m) => el('li', { class: 'cv-card' },
        el('h2', { class: 'cv-h3' }, el('span', { class: 'cv-tag' }, '✗ '), m.mistake_pl),
        el('p', {}, el('b', {}, 'Jak poprawić: '), m.fix_pl)))));
  }

  showHome();
}
