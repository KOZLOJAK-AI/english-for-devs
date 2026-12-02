# English for Devs

Aplikacja do nauki angielskiego dla programisty (poziom B1-B2) szukającego pracy w IT. Treści są po angielsku, objaśnienia i interfejs po polsku. Jeden użytkownik, bez logowania, bez płatnych usług i zewnętrznych API. Działa jak strona i jako PWA (da się dodać do ekranu głównego telefonu).

## Uruchomienie

Potrzebny Node.js 22.13 lub nowszy. Nie ma żadnych zależności, więc `npm install` nie jest potrzebne.

```
npm start
```

- `PORT` - port serwera (domyślnie 3000), np. `PORT=4100 npm start`
- `DATA_DIR` - katalog na bazę `app.db` (domyślnie `./data`, tworzy się sam; jest w `.gitignore`)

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

## Układ plików

- `src/server.js` - serwer HTTP: pliki z `public/` i API pod `/api/*`; `createServer({dataDir})`
- `src/db.js` - baza SQLite i migracje
- `src/content.js` - `loadContent('nazwa')` czyta `content/nazwa.json` (z cache)
- `src/modules/` - moduły API
- `content/` - treści nauki jako JSON (np. `flashcards/*.json`, `interview.json`, `exercises.json`, `cv.json`)
- `public/` - frontend (czysty HTML/CSS/JS), `screens/` - ekrany, `sw.js` - service worker, `icons/` - ikony
- `scripts/make-icons.js` - generuje ikony PNG (`npm run icons`)
- `DECISIONS.md` - zapis ważnych decyzji

## Postęp i serie

Cel dzienny liczony w „jednostkach nauki" (jedna powtórzona fiszka albo jedno ukończone ćwiczenie/pytanie), domyślnie 10. Dzień liczony w strefie `TZ` (domyślnie `Europe/Warsaw`), jako `YYYY-MM-DD`. Kod: `src/modules/progress.js`.

- `POST /api/activity` - body `{kind: 'flashcard'|'interview'|'work'|'cv', units: 1..100}` dopisuje jednostki do dzisiejszego dnia. Zwraca `{today:{day,units,goal,reached}, streak}`. Błędne dane = 400 z komunikatem po polsku.
- `GET /api/progress` - zwraca `{today, streak, best, last7:[{day,units,reached}], byKind:{flashcard,interview,work,cv}, total}`. `last7` to 7 dni od najstarszego do dziś, `byKind` dotyczy dzisiaj, `total` to wszystkie jednostki od początku.
- `PUT /api/settings/goal` - body `{goal: 1..200}` zapisuje cel dzienny. Zmiana celu nie zmienia historii (każdy dzień ma swoją migawkę celu).

Dzień jest „zaliczony", gdy suma jednostek ≥ cel z tego dnia. `streak` to liczba kolejnych zaliczonych dni do dziś (a jeśli dziś jeszcze nie zaliczony - do wczoraj), `best` to rekord.
