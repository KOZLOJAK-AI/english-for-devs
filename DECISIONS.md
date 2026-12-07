## 2026-12-02 Technologia: Node 22 bez zależności
- Wybór: Node.js 22, serwer na node:http, baza SQLite przez wbudowany node:sqlite, frontend w czystym JS (PWA), testy node --test. Zero zależności npm.
- Dlaczego: jedna komenda startu, brak kompilacji natywnych modułów i brak podatności w zależnościach; wystarczy dla jednego użytkownika; treści w plikach JSON łatwo sprawdzać i poprawiać.
- Kto: kierownik. Da się cofnąć: tak (moduły są rozdzielone, można podmienić serwer lub frontend)

## 2026-12-02 Zakres wersji 1 i bezpieczeństwo
- Wybór: bez logowania i bez AI w wersji 1; dostęp tylko przez Tailscale; GitHub Actions uruchamia wyłącznie testy, bez sekretów i publikacji.
- Dlaczego: tak zdecydował właściciel w prośbie; repo jest publiczne, więc w repo nie mogą się znaleźć żadne dane osobiste ani klucze.
- Kto: właściciel. Da się cofnąć: tak

## 2026-12-02 Algorytm powtórek fiszek
- Wybór: własna, uproszczona wersja SM-2 (cztery oceny, odstępy w dniach, max 10 nowych kart dziennie), odsłuch przez głos przeglądarki.
- Dlaczego: sprawdzona metoda powtórek rozłożonych w czasie, bez zewnętrznych usług i bibliotek; limit nowych kart chroni przed zalewem powtórek.
- Kto: kierownik. Da się cofnąć: tak (stan kart w jednej tabeli)

## 2026-12-02 Zasady licznika dni z rzędu
- Wybór: cel dzienny liczony w „jednostkach" (jedna powtórzona fiszka lub jedno ćwiczenie), domyślnie 10; dzień liczony w strefie Europe/Warsaw; seria nie ginie, dopóki trwa dzień, w którym cel jeszcze można zaliczyć; zmiana celu nie zmienia historii.
- Dlaczego: prosta zasada, którą łatwo zrozumieć i która nie karze za późną porę dnia.
- Kto: kierownik. Da się cofnąć: tak

## 2026-12-02 Zasady tworzenia treści fiszek
- Wybór: fiszki to głównie zwroty używane w pracy zespołu (nie pojedyncze słówka), z przykładem z życia programisty, polskim znaczeniem i uwagą o typowych błędach Polaków; treści w plikach JSON, sprawdzane testem i recenzją językową.
- Dlaczego: właściciel chce mówić i pisać w pracy, więc zwroty są cenniejsze niż izolowane słowa; angielszczyzna musi być poprawna, bo uczy się z niej człowiek.
- Kto: kierownik. Da się cofnąć: tak
