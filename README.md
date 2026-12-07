# English for Devs

Aplikacja do nauki angielskiego dla programisty (poziom B1-B2) szukającego pracy w IT. Treści są po angielsku, objaśnienia i interfejs po polsku. Jeden użytkownik, bez logowania, bez płatnych usług i zewnętrznych API. Działa jak strona i jako PWA (da się dodać do ekranu głównego telefonu).

## Uruchomienie

Potrzebny Node.js 22.13 lub nowszy. Nie ma żadnych zależności, więc `npm install` nie jest potrzebne.

```
npm start
```

- `PORT` - port serwera (domyślnie 3000), np. `PORT=4100 npm start`
- `DATA_DIR` - katalog na bazę `app.db` (domyślnie `./data`, tworzy się sam; jest w `.gitignore`)
- `CONTENT_DIR` - katalog z treściami (domyślnie `./content`); fiszki czyta z `<CONTENT_DIR>/flashcards/`
- `APP_TZ` - strefa czasowa, w której liczony jest „dzień” (postęp, serie, powtórki fiszek); domyślnie `Europe/Warsaw`. Systemowa zmienna `TZ` jest ignorowana. Błędna wartość (np. literówka) nie psuje aplikacji: przy starcie pojawia się ostrzeżenie w logu i działa `Europe/Warsaw`. Kod: `src/day.js` (jedyne miejsce, które liczy dzień).

Aplikacja nasłuchuje na `0.0.0.0`, a dostęp ma być tylko przez Tailscale (brak logowania - nie wystawiaj jej publicznie).

## Testy

```
npm test
```

Testy (`node --test`, katalog `test/`) uruchamiają serwer na wolnym porcie z tymczasowym `DATA_DIR`. Te same testy chodzą w GitHub Actions (`.github/workflows/test.yml`).

## Jak dodać moduł API

Wrzuć plik do `src/modules/` (serwer wczytuje wszystkie `*.js` alfabetycznie):

```js
export default function register({ route, db }) {
  route('GET', '/api/przyklad/:id', ({ query, body, params }) => {
    return { id: params.id };            // obiekt idzie jako JSON
    // throw Object.assign(new Error('Nie ma'), { status: 404 }); -> zwraca ten kod
  });
}
```

- `db` to `DatabaseSync` z `node:sqlite`. Zmiany w tabelach dopisuj jako nowy element na końcu tablicy `migrations` w `src/db.js` (numer wersji = pozycja w tablicy; starych nie zmieniaj).
- Nowy ekran to plik `public/screens/<nazwa>.js` z `export default async function render(container, { api })`, a `api(method, path, body)` zwraca JSON. Dopisz nazwę do `ROUTES` w `public/app.js` i link w `public/index.html`.

## Fiszki

Powtórki rozłożone w czasie (uproszczony SM-2, `src/srs.js`), ekran `public/screens/flashcards.js`, API w `src/modules/flashcards.js`. Fiszki ćwiczy się: „Pokaż odpowiedź” (spacja) → ocena „Nie umiem / Trudne / Dobrze / Łatwe” (klawisze 1-4). „Nie umiem” wraca w tej samej sesji po 4 innych kartach. Dziennie wchodzi max 10 nowych kart. Ease mieści się w 1,3-3,0, a odstęp ma sufit 365 dni. Odsłuch to głos przeglądarki (bez zewnętrznych usług); bez obsługi mowy albo bez angielskiego głosu przyciski odsłuchu są ukryte (raz pokazuje się o tym informacja po polsku).

### Format treści

Plik `content/flashcards/<kategoria>.json` na kategorię (docelowe: `standup`, `code-review`, `meetings`, `interview`, `technical`):

```json
{ "category": "standup", "title_pl": "Standup", "description_pl": "krótki opis po polsku",
  "cards": [ { "id": "standup-001", "term": "blocker", "meaning_pl": "przeszkoda blokująca pracę",
               "example": "I have no blockers today.", "example_pl": "Dziś nie mam żadnych blokerów.",
               "note_pl": "opcjonalna uwaga, np. typowy błąd Polaków" } ] }
```

- Obowiązkowe: `id` (unikalne w całym zbiorze, format `<kategoria>-<numer>`, a `category` = nazwa pliku), `term`, `meaning_pl`, `example` (max 200 znaków, kończy się `.`, `!` lub `?`). Opcjonalne: `example_pl`, `note_pl` (jeśli są, nie mogą być puste).
- `term` nie może się powtórzyć w całym zbiorze (bez rozróżniania wielkości liter). Nie zmieniaj `id` istniejących kart - pod nim zapisany jest postęp.
- `test/flashcards-content.test.js` sprawdza wszystkie pliki w `content/flashcards/`. Brak katalogu lub plików nie jest błędem (ekran pokazuje „Brak fiszek”); kategoria z pustą listą `cards` pokazuje się jako „Wkrótce”.

### API w skrócie

- `GET /api/flashcards/categories` → `[{id, title_pl, description_pl, total, new, new_left, due, learned}]` (learned = odstęp ≥ 21 dni; `new` to nowe karty, ale nie więcej niż zostało z dziennego limitu 10, a `new_left` to ten pozostały limit - ekran używa go do sumy w kafelku „Wszystkie kategorie”)
- `GET /api/flashcards/session?category=<id|all>&limit=20` → `{cards: [...]}`: najpierw zaległe powtórki (najstarsze pierwsze), potem nowe (łącznie max 10 nowych dziennie). Karta ma pełną treść, `isNew` i `previews` (za ile dni wróci przy każdej ocenie).
- `POST /api/flashcards/review` `{cardId, grade}` (`again|hard|good|easy`) → `{ok, interval_days, due_day, previews}`; zła ocena 400, nieznana karta 404.
- `GET /api/flashcards/stats` → `{total, seen, learned, dueToday, reviewedToday}`
- Stan kart: tabela `card_state` (tworzona przez moduł, nie przez `migrations`). Dzień liczony w strefie `APP_TZ` (domyślnie `Europe/Warsaw`). Karta bez `example` lub `meaning_pl` jest pomijana (ostrzeżenie w logu).
- Po każdej ocenie ekran wysyła `POST /api/activity {kind:'flashcard', units:1}` (błąd ignoruje).

## Codzienna praca

Ćwiczenia pisania po angielsku: standup, komentarz w code review, opis PR, mail, wiadomość na Slacku. Użytkownik dostaje scenariusz po polsku (czasem z angielskim materiałem, np. diffem lub logiem), pisze własną wersję i porównuje ją ze wzorcem. Ekran `public/screens/work.js` (własny styl w `public/screens/work.css`, doczytywany przez ekran), API w `src/modules/work.js`.

- Krok 1 „Zadanie”: scenariusz, materiał, pole „Twoja wersja” (szkic zapisuje się sam w przeglądarce, licznik słów). „Pokaż wzorzec” wymaga niepustej wersji, zapisuje ją na serwerze i wysyła `POST /api/activity {kind:'work', units:1}` (błąd ignoruje). Każde kliknięcie liczy się jako jedna jednostka, także przy „Spróbuj jeszcze raz”.
- Krok 2 „Porównanie”: Twoja wersja obok wzorca (na telefonie jedna pod drugą). Fragmenty pasujące do `mistakes_pl[].pattern` są podświetlone z komunikatem „Możliwy błąd”, zwroty mają odznakę „użyłeś / nie użyłeś” (przybliżone dopasowanie słów kluczowych, więc to tylko podpowiedź), poniżej lista typowych błędów Polaków oraz kopiowanie wzorca do schowka.

### Format treści

Plik `content/exercises.json` (ścieżka z `CONTENT_DIR`; brak pliku = brak ćwiczeń, ekran pokazuje „Brak ćwiczeń”):

```json
{ "types": [ { "id": "standup", "title_pl": "Standup" } ],
  "exercises": [ { "id": "standup-001", "type": "standup", "title_pl": "Status z blokerem", "difficulty": 1,
    "scenario_pl": "sytuacja i zadanie po polsku", "context": "opcjonalny angielski materiał (może być pusty)",
    "model_answer": "wzorcowa wersja po angielsku",
    "key_phrases": [ { "phrase": "I'm blocked on...", "meaning_pl": "..." } ],
    "mistakes_pl": [ { "wrong": "...", "right": "...", "why_pl": "...", "pattern": "opcjonalny regex bez flag" } ] } ] }
```

- Typy: `standup`, `code-review`, `pr-description`, `email`, `slack`. `id` ma format `<typ>-<3 cyfry>` i jest unikalne; nie zmieniaj istniejących `id` (pod nimi zapisane są odpowiedzi). `difficulty` to 1-3.
- `key_phrases` (3-6) muszą występować w `model_answer` (bez rozróżniania wielkości liter; `...` w zwrocie to wieloznacznik). Na ekranie zwrot jest „użyty”, gdy jego fragmenty (między `...`) występują w tekście użytkownika jako kolejne słowa, z tolerancją odmiany (-s/-ed/-ing) i skrótów (`I'm` = `I am`); kod w `public/screens/work-match.js`.
- `mistakes_pl` (2-4): `pattern` jest opcjonalny i ma dawać **zero fałszywych alarmów** na poprawnej angielszczyźnie. Jeśli nie ma pewności, że jest precyzyjny, usuń go (objaśnienie zostaje). Używany z flagą `i`. Wymaga pola `ok` (1-3 poprawne zdania, których wzorzec nie może złapać). Musi pasować do `wrong` i nie pasować do `right`, do `ok` ani do żadnego wzorca z całego zbioru.
- `kind` w błędzie: `"error"` (domyślnie, ekran pisze „Możliwy błąd”, „Lepiej:”) albo `"style"` (wskazówka o tonie lub naturalności, ekran pisze „Uwaga”, „Naturalniej:”).
- `test/work-content.test.js` sprawdza wszystkie te reguły.

### API w skrócie

- `GET /api/work/exercises[?type=<id>]` → `{types:[{id,title_pl,total,done}], exercises:[pełna treść + done]}` (liczniki typów dotyczą wszystkich ćwiczeń, filtr zawęża tylko listę)
- `GET /api/work/attempts/:id` → `{answer, updated_at, attempts}` albo 404
- `PUT /api/work/attempts/:id` `{answer}` (1-8000 znaków) → `{ok, attempts}`; puste/za długie 400, nieznane id 404. Każdy zapis zwiększa `attempts`.
- `GET /api/work/stats` → `{total, done}` (zrobione = jest zapisana odpowiedź)
- Tabela `exercise_attempt` jest tworzona przez moduł (nie przez `migrations`).

## Rozmowy rekrutacyjne

Ćwiczenie odpowiedzi na typowe pytania z rozmów (33 pytania: o sobie, projekty, behawioralne STAR, techniczne ogólne). Ekran `public/screens/interview.js` (własny CSS: `public/screens/interview.css`, doklejany przez ekran), API w `src/modules/interview.js`. Przebieg: wybierasz pytanie (lista z kategoriami albo „Losowe pytanie”, które najpierw wybiera te jeszcze niećwiczone) → piszesz odpowiedź po angielsku (szkic zapisuje się sam w przeglądarce) → „Porównaj ze wzorcem” pokazuje Twoją odpowiedź obok wzorca (dla pytań behawioralnych podzielonego na S/T/A/R), listę przydatnych zwrotów z oznaczeniem, które z nich użyłeś, typowe błędy Polaków i wskazówkę. „Spróbuj jeszcze raz” zostawia Twoją odpowiedź do poprawy.

- Po „Porównaj” ekran wysyła `POST /api/activity {kind:'interview', units:1}` (błąd ignoruje). Jednostka liczy się **raz na wejście w pytanie** - kolejne „Porównaj” po „Spróbuj jeszcze raz” nie nabijają celu dziennego (odpowiedź i licznik prób zapisują się za każdym razem).
- Które zwroty „użyłeś”: zwrot dzielimy na fragmenty w miejscach `...`, a każdy fragment musi wystąpić w Twoim tekście jako **kolejne słowa**, w tej samej kolejności co w zwrocie. Wielkość liter i interpunkcja nie grają roli; proste odmiany są wyrównywane (`work/works/worked/working`, `I'm = I am`, `am/is/was = be`, kilka czasowników nieregularnych, np. `went = go`, oraz krótkie `use/using/used`, `try/tried`, `do/doing`, `go/going`). Jedno słowo ze zwrotu („time” z „on time”) nie zalicza zwrotu, parafraza też nie. To pomoc w nauce, nie sprawdzanie gramatyki. Kod: `public/screens/interview-match.js` (używa go ekran i testy).
- Wzorcowe odpowiedzi to **przykłady, a nie jedna biografia** (różne wzorce zakładają różne firmy i role) - podstaw własne doświadczenia. Mówi o tym też tekst na ekranie z listą pytań.
- API: `GET /api/interview/questions[?category=<id>]` → `{categories:[{id,title_pl,total,answered}], questions:[pełna treść + answered]}`; `GET /api/interview/answers/:id` → `{answer, updated_at, attempts}` (404, gdy jeszcze brak odpowiedzi); `PUT /api/interview/answers/:id` `{answer}` (1-5000 znaków po przycięciu spacji) → `{ok, attempts}`; `GET /api/interview/stats` → `{total, answered}`. Odpowiedzi trzyma tabela `interview_answer` (tworzona przez moduł).
- Treść: `<CONTENT_DIR>/interview.json` (czytany przy każdym zapytaniu, brak pliku = pusta lista). Format: `categories:[{id,title_pl}]` i `questions:[{id, category, question, hint_pl, model_answer, star (tylko behawioralne: situation/task/action/result, a model_answer to te cztery części złożone w całość), useful_phrases:[{phrase,meaning_pl}] (4-7, muszą występować w model_answer), tips_pl, mistakes_pl:[{wrong,right,why_pl}] (0-3)}]`. Id: `<kategoria>-<3 cyfry>`; nie zmieniaj istniejących id, bo pod nimi są zapisane odpowiedzi. Testy: `test/interview-content.test.js`, `test/interview-match.test.js`, `test/interview-api.test.js`.

## CV i LinkedIn

Gotowe wzory do CV, LinkedIna i wiadomości do rekrutera (42 szablony) plus trzy narzędzia: czasowniki akcji (30), „Słabo → mocno" (15 przepisanych punktów) i typowe błędy w CV (12). Ekran `public/screens/cv.js` (własny CSS: `public/screens/cv.css`, doklejany przez ekran), API w `src/modules/cv.js`. Przebieg: wybierasz sekcję (Podsumowanie, Doświadczenie, Umiejętności i edukacja, LinkedIn, Wiadomości do rekrutera) i szablon → uzupełniasz pola po angielsku → podgląd na żywo pokazuje gotowy tekst (puste pola jako wyróżnione `[klucz]`) → „Kopiuj". Pod spodem są przydatne zwroty i wskazówka.

- Szkic zapisuje się sam (po ok. 0,8 s od ostatniej zmiany), przy „Zapisz szkic", przy wyjściu z widoku oraz przy schowaniu aplikacji lub zamknięciu karty (przy zamykaniu karty przeglądarka może nie dokończyć zapytania - wtedy zostaje autozapis); po wejściu w szablon wraca. Przy błędzie sieci szablon dostaje na liście znaczek „niezapisany", a kolejne wyjście z niego próbuje zapisać jeszcze raz. „Wyczyść" usuwa pola i szkic. Gdy wszystkie pola są puste, szkic jest usuwany z bazy.
- „Kopiuj" używa schowka przeglądarki. Przy `http://` (np. przez Tailscale) przeglądarka często go blokuje, więc ekran próbuje kopiowania awaryjnego, a gdy i to zawiedzie, zaznacza tekst do ręcznego skopiowania.
- Szablony z limitem znaków (`max_chars`: nagłówki LinkedIn 220, wiadomość do zaproszenia 300) pokazują licznik i ostrzeżenie po przekroczeniu. Darmowe konta LinkedIn mają często niższy limit zaproszenia - sprawdź w oknie zaproszenia.
- Po udanym zapisie szkicu albo skopiowaniu ekran wysyła `POST /api/activity {kind:'cv', units:1}` (błąd ignoruje), pod warunkiem że wypełniono choć jedno pole. Najwyżej **raz na szablon na wejście w ekran**.
- API: `GET /api/cv/content` → `{sections:[{id,title_pl,description_pl,total,drafts}], templates, action_verbs, bullet_upgrades, cv_mistakes_pl, drafts:{id:{klucz:tekst}}}`; `PUT /api/cv/drafts/:id` `{values:{klucz:"tekst"}}` (1-20 kluczy, wartość do 500 znaków, klucze tylko z `fields` szablonu; pusty obiekt = 400, szkic usuwa się przez DELETE) → `{ok:true}`; `DELETE /api/cv/drafts/:id` → `{ok:true}`. Nieznany szablon = 404, zły kształt danych = 400 (komunikaty po polsku). Szkice trzyma tabela `cv_draft` (tworzona przez moduł).
- Treść: `<CONTENT_DIR>/cv.json` (czytany przy każdym zapytaniu, brak pliku = pusta struktura). Szablon: `{id, section, title_pl, use_pl, text, fields:[{key,label_pl,example}], tips_pl, phrases:[{phrase,meaning_pl}], max_chars?}`. Pola liczbowe mają jednostkę w wartości (`5 years` / `1 year`), a nie w tekście szablonu - inaczej wyszłoby „1 years". W `text` pola to `{{klucz}}` (małe litery, cyfry i `_`); każdy klucz musi być w `fields` i odwrotnie, a 2-5 zwrotów musi występować w `text` dosłownie. Id: `<sekcja>-<3 cyfry>`; nie zmieniaj istniejących id, bo pod nimi są szkice. Wypełnianie szablonu: `public/screens/cv-fill.js` (używa go ekran i testy).
- Zasady treści: w CV (podsumowanie, doświadczenie, umiejętności) bez zaimków „I/my", czasownik akcji na początku punktu, liczby; w „About" i wiadomościach „I" jest naturalne; bez kwot wynagrodzeń i bez prawdziwych nazw firm czy osób (pola wypełnia użytkownik). Testy: `test/cv-content.test.js` (pilnuje m.in. liczb, zgodności pól, zwrotów, limitów znaków, braku kwot), `test/cv-fill.test.js`, `test/cv-api.test.js`.

## Układ plików

- `src/server.js` - serwer HTTP: pliki z `public/` i API pod `/api/*`; `createServer({dataDir})`
- `src/db.js` - baza SQLite i migracje
- `src/srs.js` - algorytm powtórek (czyste funkcje)
- `src/content.js` - `loadContent('nazwa')` czyta `content/nazwa.json` (z cache)
- `src/modules/` - moduły API
- `content/` - treści nauki jako JSON (np. `flashcards/*.json`, `interview.json`, `exercises.json`, `cv.json`)
- `public/` - frontend (czysty HTML/CSS/JS), `screens/` - ekrany, `sw.js` - service worker, `icons/` - ikony
- `scripts/make-icons.js` - generuje ikony PNG (`npm run icons`)
- `DECISIONS.md` - zapis ważnych decyzji

## Postęp i serie

Cel dzienny liczony w „jednostkach nauki" (jedna powtórzona fiszka albo jedno ukończone ćwiczenie/pytanie), domyślnie 10. Dzień liczony w strefie `APP_TZ` (domyślnie `Europe/Warsaw`), jako `YYYY-MM-DD` (`src/day.js`). Kod postępu: `src/modules/progress.js`.

- `POST /api/activity` - body `{kind: 'flashcard'|'interview'|'work'|'cv', units: 1..100}` dopisuje jednostki do dzisiejszego dnia. Zwraca `{today:{day,units,goal,reached}, streak}`. Błędne dane = 400 z komunikatem po polsku.
- `GET /api/progress` - zwraca `{today, goal, streak, best, last7:[{day,units,reached}], byKind:{flashcard,interview,work,cv}, total}`. `goal` to aktualnie ustawiony cel (obowiązuje od dziś, a gdy dziś jest już zaliczone - od jutra, patrz niżej), a `today.goal` to cel dzisiejszego dnia. `last7` to 7 dni od najstarszego do dziś, `byKind` dotyczy dzisiaj, `total` to wszystkie jednostki od początku.
- `PUT /api/settings/goal` - body `{goal: 1..200}` zapisuje cel dzienny. Zmiana celu nie zmienia historii (każdy dzień ma swoją migawkę celu). Gdy dzisiejszy dzień jest już zaliczony (suma ≥ cel z migawki), zmiana celu nie cofa zaliczenia: dzisiejsza migawka zostaje, a nowy cel działa od jutra (ekran Start to pokazuje). Dopóki dzień nie jest zaliczony, zmiana celu przelicza też dzisiaj.

Dzień jest „zaliczony", gdy suma jednostek ≥ cel z tego dnia. `streak` to liczba kolejnych zaliczonych dni do dziś (a jeśli dziś jeszcze nie zaliczony - do wczoraj), `best` to rekord.
