# EchoMesh

[English](README.md) | **Polski**

[![CI](https://github.com/sksooper/echomesh/actions/workflows/ci.yml/badge.svg)](https://github.com/sksooper/echomesh/actions/workflows/ci.yml)
[![CD](https://github.com/sksooper/echomesh/actions/workflows/cd.yml/badge.svg)](https://github.com/sksooper/echomesh/actions/workflows/cd.yml)

Chmurowa platforma do inteligentnego monitoringu hałasu miejskiego i zdarzeń akustycznych (Wrocław).

Projekt studencki budowany od zera, krok po kroku — każda zmiana ma osobny commit.

**Status:** wersja **v2.0.0** (final) — działa na AWS EC2, wdrażana automatycznie (CI/CD).

## Stack
- Frontend: React + Vite + TypeScript + Tailwind CSS
- Backend: NestJS (TypeScript), sterownik `pg`
- Baza: PostgreSQL 16 + PostGIS + pgRouting
- Infrastruktura: Docker Compose, GitHub Actions (CI/CD), GitHub Container Registry, AWS EC2, Caddy (HTTPS)

## Uruchomienie
```bash
cp .env.example .env
docker compose up --build
```
- Aplikacja: http://localhost:5173 (karta „Stan systemu”)
- API: http://localhost:3000/health

## Przydatne komendy
| Sytuacja | Komenda |
|---|---|
| Start w tle | `docker compose up -d` |
| Zmiana zależności (`package.json`) | `docker compose up -d --build -V` |
| Zmiana `.env` | `docker compose up -d --force-recreate backend` |
| Logi | `docker compose logs -f backend` |
| Reset bazy do danych demo | `docker compose down -v` (kasuje wolumen!) |

Skrypt `db/init.sql` wykonuje się tylko na pustym wolumenie — po jego zmianie potrzebny jest `down -v`.

## API
| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/health` | stan API i bazy (wersje PostGIS / pgRouting) — publiczny |
| POST | `/auth/register` | rejestracja konta mieszkańca, zwraca `{ token, user }` — publiczny |
| POST | `/auth/login` | logowanie, zwraca `{ token, user }` — publiczny |
| GET | `/auth/me` | zalogowany użytkownik (przywracanie sesji) |
| PATCH | `/auth/password` | `{ currentPassword, newPassword }` — zmiana własnego hasła; zwraca nowy token, stare przestają działać |
| POST | `/chat/report` | zgłoszenie hałasu `{ message, lat, lng }` — analiza, weryfikacja z wydarzeniami, odpowiedź chatbota i plan ochrony przed hałasem (`protection`) |
| POST | `/protection/feedback` | ocena planu ochrony `{ reportId, helpful, entryIds }` — tylko autor zgłoszenia (cudze → 404) |
| GET | `/protection/kb` | baza wiedzy planów ochrony z liczbą ocen 👍/👎 — **analityk** |
| GET | `/chat/reports/mine` | własne zgłoszenia użytkownika ze statusami |
| GET | `/chat/reports?review=pending` | kolejka moderacji (z treścią zgłoszeń) — **analityk** |
| POST | `/routes/walk` | najkrótsza trasa piesza `{ from: { lat, lng }, to: { lat, lng } }` → `{ coordinates, distanceM, durationMin }` |
| GET | `/transit/stops` | przystanki komunikacji miejskiej (z importu GTFS) |
| GET | `/transit/stops/:id/departures` | najbliższe odjazdy z przystanku (3 h) + hałas komunikacji w tej godzinie i najbliższy czujnik + ważność rozkładu |
| GET | `/transit/segments` | odcinki tras między przystankami z liczbą przejazdów tramwajów i autobusów (3 typy dni × 24 h) |
| POST | `/routes/quiet` | cicha trasa pieszo lub rowerem + najkrótsza do porównania `{ mode?, from, to, sensitivity?, maxDetour? }` → `{ mode, quiet, direct, detourLimited, … }` |
| GET | `/stats/kpi?hours=24` | wskaźniki KPI: średni hałas, czujniki online, anomalie, godzina szczytu — **analityk** |
| GET | `/stats/hourly?hours=24&sensorId=1` | średnie godzinowe per czujnik (dane do wykresu) — **analityk** |
| GET | `/stats/export?hours=24` | raport CSV (separator `;`, przecinek dziesiętny, BOM UTF-8 — otwiera się poprawnie w polskim Excelu) — **analityk** |
| PATCH | `/sensors/:id/status` | `{ status: "active" \| "inactive" \| "maintenance" }` — **admin** |
| GET | `/users` | lista użytkowników — **admin** |
| PATCH | `/users/:id/role` | `{ role: "resident" \| "analyst" \| "admin" }` — **admin** (własnej roli zmienić nie można) |
| PATCH | `/chat/reports/:id/review` | `{ decision: "approved" \| "rejected" }` — **analityk**; zatwierdzenie tworzy alert na mapie |
| GET | `/sensors` | lista czujników z ostatnim odczytem i flagą `stale` |
| GET | `/sensors/:id` | szczegóły jednego czujnika |
| POST | `/measurements` | nowy pomiar `{ "sensorId": 1, "dbLevel": 72.5 }` (publiczny) |
| GET | `/measurements?sensorId=1&hours=24` | historia odczytów czujnika |
| GET | `/alerts?hours=24&minDb=75&sensorId=2&source=report&limit=50` | strumień alertów (filtry opcjonalne; `source`: `measurement` / `report`) |
| GET | `/city-events?scope=current` | wydarzenia miejskie: `current` (trwające + zaplanowane), `active`, `all` |
| GET | `/city-events/:id` | jedno wydarzenie |
| POST | `/city-events` | nowe wydarzenie `{ title, startTime, endTime, lat, lng }` — **admin** |
| PATCH | `/city-events/:id` | zmiana wybranych pól (`lat` i `lng` razem) — **admin** |
| DELETE | `/city-events/:id` | usunięcie wydarzenia (204) — **admin** |

Walidacja: `sensorId` ≥ 1 (czujnik musi istnieć i być aktywny), `dbLevel` w zakresie 0–200.

## Alerty
- Pomiar >= `ALERT_THRESHOLD_DB` (domyślnie 75 dB) tworzy alert (`alertCreated: true` w odpowiedzi `POST /measurements`).
- Ochrona przed zalewem: maksymalnie jeden alert na czujnik w ciągu `ALERT_COOLDOWN_SECONDS` (domyślnie 60 s).
- Ważność: >= 85 dB krytyczny, w przeciwnym razie ostrzeżenie (liczona na froncie).

## Symulator strumienia danych
```powershell
.\scripts\simulate.ps1                        # Windows PowerShell, czujniki 1-5 co 2 s
.\scripts\simulate.ps1 -Sensors 1,3 -Interval 5
```
```bash
bash scripts/simulate.sh                      # Linux / macOS / Git Bash
SENSORS="1 3" INTERVAL=5 bash scripts/simulate.sh
```
Karty czujników na stronie głównej odświeżają się co 5 s. Odczyt starszy niż 60 min jest szary (nieaktualny).

## Mapa i model hałasu (frontend)
- Mapa: Leaflet + kafelki OpenStreetMap (© autorzy OpenStreetMap, ODbL). Znaczniki czujników mają kolor wg poziomu dB i pulsują, gdy odczyt jest świeży; szary = brak odczytu lub starszy niż 60 min.
- Kliknięcie czujnika na mapie lub na liście zaznacza go po obu stronach i przesuwa mapę.
- Mapa termiczna: obraz rysowany na `<canvas>` z modelu IDW — `idw = Σ(dB/d²) / Σ(1/d²)` — zmieszanego z tłem 50 dB; wpływ czujnika wygasa płynnie do 1500 m (`lib/noise-model.ts`, `lib/heatmap.ts`).
- Warstwy (czujniki / mapa termiczna / wydarzenia / zgłoszenia / hałas komunikacji / przystanki) można włączać i wyłączać w prawym górnym rogu mapy; legenda jest w lewym dolnym rogu.

## Wydarzenia miejskie (CityEvents)
- Strefa wydarzenia to koło o promieniu `EVENT_RADIUS_M` (domyślnie 300 m) wokół punktu. Na mapie: trwające = fioletowa pełna linia, zaplanowane = szara przerywana.
- Alert z pomiaru dostaje dopisek „(w pobliżu trwa wydarzenie: …)”, gdy czujnik leży w strefie trwającego wydarzenia (`CityEventsService.findActiveNear`, odległość w metrach przez `::geography`).
- Model hałasu dolicza do +20 dB w środku strefy trwającego wydarzenia (malejąco do 1,5 × promienia).
- Przykład (PowerShell):
```powershell
$e = '{"title":"Koncert testowy","startTime":"2026-11-20T18:00:00Z","endTime":"2026-11-20T22:00:00Z","lat":51.1100,"lng":17.0322}'
Invoke-RestMethod -Method Post -Uri http://localhost:3000/city-events -ContentType application/json -Body $e
```
- Zapis, edycja i usuwanie wydarzeń: tylko rola `admin`.

## Uwierzytelnianie i role
- Rejestracja tworzy konto **mieszkańca**; hasło jest skracane algorytmem scrypt (losowa sól). Logowanie zwraca token JWT (HS256, domyślnie 8 h), który frontend wysyła w `Authorization: Bearer <token>`.
- Globalne strażniki: `AuthGuard` (token → użytkownik z bazy, przy każdym żądaniu) i `RolesGuard`. **Każdy endpoint wymaga logowania**, chyba że ma `@Public()`: `/health`, `/auth/register`, `/auth/login` i `POST /measurements` (symulator nie ma konta).
- Role dziedziczą uprawnienia: `admin` ⊃ `analyst` ⊃ `resident`. `@Roles('admin')` wpuszcza tylko administratora, `@Roles('analyst')` — analityka i administratora. Brak tokenu = 401, zbyt niska rola = 403.
- Konta demonstracyjne (gdy `SEED_DEMO_USERS=true`): `mieszkaniec@`, `analityk@` i `admin@echomesh.test` — po jednym na rolę, do pracy lokalnej i testów integracyjnych; domyślne hasła są w `backend/src/users/demo-users.ts`. Strona logowania ich nie pokazuje. Na serwerze hasła trzeba zmienić albo konta usunąć — polecenie `npm run users` (patrz [cloud/README.md](cloud/README.md)).
- **Zmiana hasła (v2):** każdy użytkownik zmienia hasło w menu konta (`PATCH /auth/password`: obecne + nowe hasło). Wszystkie wcześniejsze tokeny tego konta przestają działać (kolumna `users.password_changed_at` porównywana z `iat` tokenu w `AuthGuard`), a odpowiedź zawiera nowy token dla bieżącej sesji.
- **Konta z serwera:** `npm run users -- list | create-admin | promote | password | delete-demo` — tworzenie administratora bez żadnej „furtki” na stronie, hasło wpisywane ukryte.

- Zmienne `.env`: `JWT_SECRET` (w produkcji długi, losowy ciąg), `JWT_EXPIRES_IN_SECONDS`, `SEED_DEMO_USERS`. Po zmianie: `docker compose up -d --force-recreate backend`.
- Nadanie roli: panel **Administracja** albo z serwera `docker compose exec backend npm run users -- promote <email>` (rola administratora).
- Symulator nadal działa bez logowania (`POST /measurements` jest publiczny).

## Zgłoszenia hałasu (chatbot)
- Zalogowany użytkownik klika **„Zgłoś hałas”** (lewy górny róg mapy), opisuje hałas i **wskazuje miejsce na mapie** (kliknięcie albo przeciągnięcie znacznika-rombu).
- Backend analizuje treść regułami (`chatbot/analysis.ts`, słowa kluczowe PL/EN/UA): czy to hałas, jaki typ (muzyka, remont, ruch, alarm, petardy, głosy, zwierzęta), czy na zewnątrz / w budynku, kiedy (np. „wczoraj o 22”), czy zgłoszenie jest wiarygodne (np. nie dotyczy przyszłości, nie jest „testem”), oraz dobiera 2–3 porady.
- Weryfikacja z harmonogramem wydarzeń (`ChatbotService.verify`): najpierw **po lokalizacji** (trwające wydarzenie w promieniu `EVENT_RADIUS_M`), potem **po nazwie z treści** (`chatbot/event-matcher.ts`). Wynik zapisany w `chat_reports.status`:

| Status | Znaczenie | Moderacja (`review_status`) |
|---|---|---|
| `planned` | hałas zaplanowany (wydarzenie), zgłoszenie odrzucone automatycznie | `none` |
| `needs_info` | treść nie opisuje hałasu lub jest niewiarygodna — prośba o doprecyzowanie | `none` |
| `incident` | prawdziwy incydent, czeka na analityka | `pending` |

- Limit zgłoszeń: `CHAT_MAX_REPORTS_PER_HOUR` (domyślnie 10 na użytkownika; po przekroczeniu 429).
- Pole `chat_reports.analysis` (JSONB) przechowuje szczegóły analizy (typ hałasu, miejsce, uwagi, `usedLlm`).

### LLM (analiza zgłoszeń)
- Gdy ustawiony jest `LLM_API_KEY`, treść analizuje model językowy (API zgodne z OpenAI, domyślnie Groq: `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS`). **Jedno zapytanie na zgłoszenie**, krótki angielski prompt, pamięć podręczna 10 min.
- Model zwraca JSON: czy to hałas, wiarygodność, nazwa wydarzenia (z listy trwających), typ, miejsce, czas, porady. Odpowiedź jest **walidowana** (nieznane pola i wartości są odrzucane); treść zgłoszenia trafia do promptu jako dane w znaczniku `<report>`, a nie jako polecenia.
- Bez klucza, przy timeoucie, błędzie HTTP lub niepoprawnej odpowiedzi chatbot **sam przechodzi na reguły** (tryb awaryjny) — zgłoszenia działają zawsze. Po zmianie `.env`: `docker compose up -d --force-recreate backend`.

### Moderacja i alerty ze zgłoszeń
- Zgłoszenia `incident` trafiają do kolejki (zakładka **Moderacja** dla analityka i administratora). **Zatwierdzenie** w jednej transakcji ustawia `review_status = approved` i tworzy alert `source = report` — widoczny dla wszystkich jako marker na mapie i w strumieniu zdarzeń, **bez treści zgłoszenia** (prywatność). **Odrzucenie** tylko zmienia status.
- Mieszkaniec widzi stan swoich zgłoszeń w zakładce **Zgłoszenia** (zaplanowane / do doprecyzowania / czeka / zatwierdzone / odrzucone).

### Plan ochrony przed hałasem (RAG, v2)
Druga innowacja projektu obok analizy zgłoszeń przez LLM: po zgłoszeniu hałasu chatbot dołącza **osobisty plan ochrony** oparty na **bazie wiedzy** (Retrieval-Augmented Generation). Model nie wymyśla porad — układa plan wyłącznie z wybranych, sprawdzonych wpisów i podaje przy każdym kroku ich numery.
- **Baza wiedzy** (`backend/src/protection/knowledge-base.ts`): ok. 20 krótkich porad PL / EN / UA ze źródłami (zalecenia WHO 1999 i 2009, art. 51 Kodeksu wykroczeń, Straż Miejska 986, akustyka budowlana, norma EN 352…) i tagami: typ hałasu, noc / dzień, w budynku / na zewnątrz, zaplanowane wydarzenie, horyzont (*teraz* / *na noc* / *jeśli się powtarza*). Przy starcie backend kopiuje plik do tabeli `kb_entries` (wpisy usunięte z pliku znikają z bazy) — zmiana porad = edycja pliku i restart.
- **Retrieval** (`protection/kb-schema.ts`): ranking hybrydowy w PostgreSQL — dopasowanie tagów do zgłoszenia (typ hałasu, cisza nocna 22–6, miejsce, wydarzenie) + wyszukiwanie pełnotekstowe (`tsvector`, rdzenie słów z treści zgłoszenia) + premia z ocen użytkowników. Do planu trafiają najlepsze wpisy, maks. 2 na horyzont.
- **Kontekst:** poziom hałasu z najbliższego aktywnego czujnika (do 800 m, odczyt do 15 min), a gdy go brak — typowy poziom dla rodzaju hałasu; koniec trwającego wydarzenia.
- **Generation** (`protection/plan-llm.ts`): gdy działa LLM, model dostaje kontekst i ponumerowane wpisy i zwraca JSON z krokami w języku użytkownika. Odpowiedź jest sprawdzana (znane horyzonty, długość, **każdy krok musi wskazywać istniejący wpis**); w przeciwnym razie (lub bez klucza) plan z reguł — każdy wpis to jeden krok.
- **Kalkulator ekspozycji** (frontend, `lib/exposure.ts`): przełączniki środków (zamknięte okno −15 dB, pokój po cichej stronie −7 dB, zatyczki −20 dB, szum — maskuje) przeliczają szacowany poziom przy uchu i porównują go z zaleceniem WHO (30 dB nocą w sypialni, 35 dB w dzień). Środki polecone w planie są zaznaczone na start. To przybliżenie, nie pomiar.
- **Oceny 👍 / 👎** pod planem (`POST /protection/feedback`, tabela `kb_feedback`) zmieniają ranking wpisów; administrator widzi bazę wiedzy z liczbą ocen w zakładce **Administracja**.

### Głos
- W oknie czatu przycisk **„Mów zamiast pisać”** (rozpoznawanie mowy, Web Speech API, `pl-PL`) i opcja **„Czytaj odpowiedzi”** (synteza mowy). Działa w przeglądarkach z obsługą Web Speech API (Chrome / Edge / Safari); w pozostałych przycisk jest ukryty.

## Trasy piesze i rowerowe
- **Import dróg z OpenStreetMap** (jednorazowo, wymaga internetu w kontenerze): `docker compose exec backend npm run import:osm`. Skrypt pobiera przez Overpass API drogi i ścieżki dostępne dla pieszych oraz wszystkie drogi rowerowe z obszaru `OSM_BBOX` (domyślnie cały Wrocław; pobierany kafelkami ok. 0,1° jeden po drugim), buduje graf (`road_vertices` = węzły OSM, `road_edges` = odcinki między sąsiednimi węzłami) i zapisuje go w jednej transakcji; ponowne uruchomienie zastępuje dane. Każdy pobrany kafelek trafia od razu do pamięci podręcznej na dysku (`/tmp/echomesh-osm` w kontenerze): jeśli import przerwie się w połowie (np. przeciążony serwer Overpass), ponowne uruchomienie bierze gotowe kafelki z dysku i pobiera z sieci tylko brakujące; po udanym zapisie do bazy pamięć jest czyszczona, więc kolejny import pobiera świeże dane. Tabele powstają w skrypcie (`IF NOT EXISTS`), więc nie trzeba kasować bazy. Pomijane są drobne drogi, które dla tras po mieście nic nie wnoszą, a mnożą rozmiar grafu: dojazdy wewnątrz osiedli i do garaży (`highway=service`), drogi polne (`track`) oraz osobno narysowane chodniki i przejścia (`footway=sidewalk|crossing`) — pieszy idzie wtedy wzdłuż samej ulicy.
- **`POST /routes/walk`**: punkt jest „przyciągany” do najbliższego wierzchołka grafu (indeks GIST, operator `<->`; dalej niż 500 m od drogi → 400), potem `pgr_dijkstra` (pgRouting) liczy najkrótszą trasę po nieskierowanym grafie. Do algorytmu trafiają tylko krawędzie z prostokąta wokół startu i celu, więc zapytanie nie ładuje całej sieci. Czas = dystans przy 5 km/h. Brak zaimportowanych dróg → 503, brak połączenia punktów → 404.
- Na froncie: zakładka **Trasa** — punkty A i B wskazuje się kliknięciem na mapie, wynik (dystans, czas) widać w panelu, a niebieska linia na mapie.
- **Rowerem (v2):** przy imporcie każdy odcinek dostaje z tagów OSM (`scripts/bike.ts`, testy `bike.test.ts`): `foot` (czy pieszo), `bike_forward` / `bike_backward` (czy rowerem w kierunku rysowania drogi i pod prąd — ulice jednokierunkowe, ronda, kontrapasy `oneway:bicycle=no` / `cycleway=opposite_lane`) oraz `bike_factor` — „wygodę” jako mnożnik długości: droga rowerowa lub pas rowerowy 1,0–1,05, osiedlowa 1,2, ruchliwa `primary` 1,8, chodnik z pozwoleniem dla rowerów 1,4; schody i `bicycle=no/dismount` wykluczone. Trasa rowerowa to Dijkstra po grafie **skierowanym** (`cost` / `reverse_cost`, −1 = zakaz), więc unika jazdy pod prąd i woli drogi rowerowe; czas liczony dla 15 km/h (pieszo 5 km/h). Kolumny są dopisywane do istniejącej tabeli (`ALTER … ADD COLUMN IF NOT EXISTS`, także przy starcie backendu), ale **drogi rowerowe pojawiają się dopiero po ponownym `npm run import:osm`**.
- Ograniczenia: punkt przyciągany jest do węzła, a nie do dowolnego miejsca na odcinku. `POST /routes/walk` zwraca samą najkrótszą trasę; trasa uwzględniająca hałas to `POST /routes/quiet` (niżej).

## Komunikacja miejska (GTFS, v2)
- **Import rozkładu MPK** (wymaga internetu w kontenerze): `docker compose exec backend npm run import:gtfs`. Skrypt pyta API otwartych danych Wrocławia (`api.open-data.cui.wroclaw.pl/od2/6/` — lista archiwów GTFS publikowanych co tydzień, często z wyprzedzeniem), pobiera najnowsze po kolei i wybiera to, które **obowiązuje dzisiaj** (daty z `feed_info.txt` / `calendar.txt`). Gdy w bazie jest już ten sam plik, kończy się od razu — można go więc uruchamiać codziennie; `-- --force` wymusza ponowny import. Bez internetu można podać plik: `docker compose cp gtfs.zip backend:/tmp/gtfs.zip`, potem `docker compose exec backend npm run import:gtfs -- /tmp/gtfs.zip`. Import zastępuje poprzedni rozkład w jednej transakcji.
- **Przetwarzanie** (`backend/src/transit/`): własny czytnik ZIP (`zip.ts`, bez zależności) i parser CSV; `gtfs.ts` buduje z `stops / routes / trips / stop_times / calendar / shapes` trzy tabele: `transit_stops`, `transit_departures` (linia, kierunek, minuta odjazdu, maska dni tygodnia — ten sam odjazd z różnych dni to jeden wiersz) i `transit_segments` (odcinek między kolejnymi przystankami, wycięty z kształtu trasy i uproszczony algorytmem Douglasa-Peuckera, z liczbą przejazdów tramwajów i autobusów w każdej godzinie dnia roboczego, soboty i niedzieli). Wyjątki z `calendar_dates.txt` (święta) są pomijane — liczymy „typowy tydzień”; po terminie ważności rozkład nadal działa w ten sposób, a interfejs o tym ostrzega.
- **Hałas komunikacji** (`transit/noise.ts`, `frontend/src/lib/transit-noise.ts`): uproszczony model energetyczny `LAeq,1h = 10·log10((n_tramw·10^(84/10) + n_autob·10^(80/10)) / 3600)` — każdy przejazd to porcja energii o poziomie SEL (ok. 84 dB tramwaj, 80 dB autobus, ok. 10 m od toru). Np. 20 tramwajów na godzinę ≈ 61 dB. To szacunek do porównywania ulic i godzin (bez samochodów), a nie pomiar.
- **Na mapie:** warstwa **„Hałas komunikacji”** — odcinki tras w kolorach skali dB (tramwaje grubszą linią) dla wybranego typu dnia i godziny (suwak w panelu warstw; domyślnie teraz); warstwa **„Przystanki”** (widoczna po przybliżeniu) — kliknięcie przystanku pokazuje najbliższe odjazdy z liniami i kierunkami, hałas komunikacji w tej godzinie i odczyt najbliższego czujnika (do 300 m). Obie warstwy są domyślnie wyłączone, a dane pobierane przy pierwszym włączeniu.

## Wdrożenie: AWS EC2 i CD (v2)
- Aplikacja działa na serwerze **AWS EC2** (Ubuntu 24.04, Docker Compose) pod domeną z HTTPS (Caddy + Let's Encrypt); frontend i API są pod jednym adresem (`https://domena/` i `https://domena/api/…`), baza i backend nie mają portów publicznych.
- **CD** (`.github/workflows/cd.yml`): po zielonym CI na `main` GitHub Actions buduje obrazy produkcyjne (`backend/Dockerfile.prod`, `frontend/Dockerfile.prod`), publikuje je w GitHub Container Registry z tagiem = skrót hasha commita, wdraża przez SSH skryptem `cloud/deploy.sh` (healthcheck, automatyczny powrót do poprzedniej wersji), wykonuje test dymny przez HTTPS i w razie błędu wycofuje wdrożenie. Historia wdrożeń: zakładka **Environments → production** na GitHubie.
- Instrukcja krok po kroku (konto AWS, domena DuckDNS, sekrety GitHub, import danych, obsługa serwera, próba lokalna): **[cloud/README.md](cloud/README.md)**.

## Testy i CI
- **Testy jednostkowe:** `docker compose exec backend npm test` — wbudowany runner `node:test`, bez dodatkowych zależności. Obejmuje czyste moduły: hasła, JWT, role, analizę zgłoszeń, dopasowanie wydarzeń, walidację odpowiedzi LLM, bazę wiedzy i plan ochrony przed hałasem, czytnik ZIP, parser GTFS i wybór obowiązującego archiwum z API, model hałasu komunikacji, graf dróg, zapytanie Overpass i pamięć podręczną kafelków, koszt cichej trasy i CSV (pliki `*.test.ts` obok kodu).
- **Testy integracyjne:** `docker compose exec backend npm run test:int` — pliki `backend/src/integration/*.int-test.ts` wysyłają prawdziwe żądania HTTP do działającego backendu (a ten do bazy PostGIS / pgRouting): rejestracja i logowanie, zmiana hasła, role i tokeny, pomiary i alerty, wydarzenia, pełna ścieżka „zgłoszenie → moderacja → alert”, plan ochrony i jego oceny, przystanki i odjazdy z GTFS, trasy piesze i ciche, analityka i CSV. Wymagają kont demo (`SEED_DEMO_USERS=true`), sieci dróg i rozkładu jazdy. Zostawiają w bazie nieszkodliwe ślady (konta `*@echomesh.test`, pomiary, zatwierdzone zgłoszenie testowe); wydarzenia testowe usuwają po sobie.
- **Testowa sieć dróg:** `docker compose exec backend npm run seed:test-roads` tworzy sztuczną siatkę ulic wokół Rynku — tylko gdy w bazie nie ma jeszcze dróg (lokalnie zwykle niepotrzebne, bo jest `import:osm`). Podobnie `npm run seed:test-transit` tworzy mały testowy rozkład (3 przystanki, tramwaj i autobus przez całą dobę) — tylko gdy nie zaimportowano prawdziwego.
- **CI (GitHub Actions, `.github/workflows/ci.yml`):** przy każdym pushu na `main` i każdym pull requeście uruchamiają się trzy zadania: *Backend — build and unit tests* (`npm ci`, kompilacja, testy jednostkowe), *Frontend — translations, type check and build* (kompletność tłumaczeń, sprawdzenie typów i `vite build`) oraz *API integration tests* (`docker compose up` bazy i backendu, testowa sieć dróg i rozkład jazdy, `npm run test:int`; przy błędzie logi kontenerów). Wynik widać w zakładce **Actions** i jako ✓ / ✗ przy commicie; odznaki na górze README pokazują stan CI i ostatniego wdrożenia (CD).
- Zależności są zablokowane w `package-lock.json` (backend i frontend), dzięki czemu CI i Docker instalują dokładnie te same wersje (`npm ci`).

## Ciche trasy
- **`POST /routes/quiet`**: `{ "mode": "walk|bike", "from": {…}, "to": {…}, "sensitivity": "low|medium|high", "maxDetour": 0.5 }` (pola poza `from`/`to` opcjonalne; `maxDetour`: 0.25 / 0.5 / 1 = +25% / +50% / +100%, `null` = bez limitu). Zwraca `quiet` (cicha trasa) i `direct` (najkrótsza do porównania); każda ma `coordinates`, `distanceM`, `durationMin`, `avgDb`, `maxDb`.
- **Model hałasu w SQL** (`routes/noise-sql.ts`) to ta sama matematyka co termiczna mapa na froncie: IDW z ostatnich odczytów aktywnych czujników (świeżych, `STALE_MINUTES`), zmieszane z tłem 50 dB (zasięg 1500 m), plus do +20 dB wokół trwających wydarzeń. Poziom liczony jest w środku każdej krawędzi i zapisywany w tabeli tymczasowej `route_edges` (jedna transakcja = jeden model dla wszystkich wariantów trasy).
- **Koszt krawędzi:** `długość × (1 + wrażliwość × ((dB − 50) / 10)²)`; wrażliwość: niska = 1, średnia = 2,5, wysoka = 6; cichsze niż tło nie dostaje bonusu. `pgr_dijkstra` liczy trasę z tym kosztem.
- **Limit objazdu:** jeśli cicha trasa jest dłuższa niż najkrótsza × (1 + `maxDetour`), wrażliwość jest zmniejszana o połowę (do 5 razy); gdy to nie pomaga, zwracana jest najkrótsza (`sensitivityUsed = 0`). Flaga `detourLimited` mówi, że limit zadziałał.
- Na froncie (zakładka **Trasa**): przełącznik **Pieszo / Rowerem**, wybór wrażliwości i limitu objazdu, cicha trasa (niebieska) i najkrótsza (szara, przerywana) na mapie oraz tabela porównawcza (dystans, czas, średni i maksymalny hałas).
- Czyste elementy logiki (`routes/quiet.ts`: koszt, limit objazdu, wybór wrażliwości) i walidacja DTO są pokryte testami: `docker compose exec backend npm test`.

## Analityka i administracja
- Po zalogowaniu w nagłówku widać przełącznik widoków: **Mapa** (wszyscy), **Analityka** (analityk i administrator), **Administracja** (tylko administrator).
- **Analityka:** karty KPI dla wybranego zakresu (6 h – 7 dni), wykres średnich godzinowych (Recharts; wszystkie czujniki lub jeden — wtedy linia średnia i maksymalna) z zaznaczonym progiem alertu 75 dB oraz przycisk **Eksport CSV**.
- **Administracja:** zmiana statusu czujnika (aktywny / nieaktywny / serwis; nieaktywny nie przyjmuje pomiarów), lista użytkowników ze zmianą roli (nie można zmienić własnej roli, więc zawsze zostaje co najmniej jeden administrator) oraz baza wydarzeń miejskich (dodawanie, edycja, usuwanie — wydarzenia od razu pojawiają się na mapie).
- Uprawnienia egzekwuje backend (`@Roles`), a widoki w interfejsie tylko go odzwierciedlają.

## Języki i motyw
- **Trzy języki interfejsu: polski (domyślny), angielski i ukraiński.** Przełącznik PL / EN / UA jest w nagłówku i na ekranie logowania; zmiana działa od razu, bez przeładowania strony, a wybór zapamiętuje przeglądarka (`localStorage`). Tłumaczone są wszystkie teksty interfejsu, formaty dat i liczb (`61,5 dB` / `61.5 dB`), podpis licencji mapy, a także język rozpoznawania i czytania mowy w czacie.
- **Jak to działa (`frontend/src/i18n/`):** własna, mała implementacja bez bibliotek. Kluczem tłumaczenia jest tekst polski: w kodzie `t('Wyloguj')`, a słowniki `locales/en.json` i `locales/uk.json` mapują go na inne języki (brak wpisu = tekst polski). Wstawki w nawiasach klamrowych: `t('Moderacja ({n})', { n: 3 })`; `tx()` pozwala wstawić do zdania element React (np. pogrubienie), a `tk()` oznacza klucz w stałych, tłumaczony dopiero przy wyświetlaniu.
- **Kontrola tłumaczeń:** `npm run check:i18n` (skrypt `frontend/scripts/check-i18n.mjs`, także w CI) zbiera z kodu wszystkie klucze i sprawdza, czy każdy ma tłumaczenie EN i UA z tymi samymi wstawkami `{…}`; brak tłumaczenia zatrzymuje CI.
- **Jasny i ciemny motyw:** przycisk ze słońcem / księżycem obok przełącznika języka. Przy pierwszej wizycie motyw wynika z ustawień systemu, potem z wyboru użytkownika. Ciemny motyw nie wymagał zmian w komponentach: kolory Tailwinda są czytane ze zmiennych CSS, które w ciemnym motywie mają odwróconą skalę (`tailwind.config.js`); kafelki mapy OSM są odwracane filtrem CSS, a znaczniki, strefy i mapa termiczna zachowują prawdziwe kolory.
- **Teksty z backendu w języku interfejsu:** frontend wysyła w każdym zapytaniu nagłówek `Accept-Language` (`pl` / `en` / `uk`), a backend (`backend/src/i18n/`, ta sama zasada „polski tekst = klucz”, słowniki `en.ts` i `uk.ts`) odpowiada w tym języku: opisy alertów, odpowiedź i porady chatbota (także porady od LLM — prompt podaje język), nagłówki eksportu CSV. Opis alertu jest budowany przy odczycie (z poziomu hałasu, wydarzenia, które trwało wtedy w pobliżu czujnika, albo typu hałasu ze zgłoszenia), więc także stare alerty zmieniają język. Brak nagłówka = polski. Komunikaty błędów API zostają techniczne (po angielsku) — interfejs pokazuje własne, przetłumaczone teksty. Kompletność słowników backendu sprawdza test jednostkowy `i18n.test.ts`.

## Wygląd na telefonie i tablecie
- **Nagłówek:** na wąskim ekranie widać tylko logo, kropkę stanu systemu i przycisk menu ☰ (widoki, stan, język, motyw, zmiana hasła, wylogowanie); od szerokości tabletu wszystko jest w nagłówku.
- **Zakładki panelu** to siatka „ikona + podpis” z pełnymi nazwami — mieszczą się naraz w każdym języku, bez przewijania w poziomie; liczba zgłoszeń do moderacji jest plakietką przy ikonie.
- **Telefon:** mapa zajmuje cały ekran, zakładki są w dolnym pasku nawigacji, a wybrana zakładka wysuwa się od dołu jako panel nad mapą (ponowne dotknięcie zakładki lub ✕ chowa go; podczas wskazywania punktu na mapie panel znika sam). Warstwy i legenda mapy są schowane pod przyciskiem **Warstwy** (także w orientacji poziomej).
- **Komputer (od 1024 px):** stały panel boczny z zakładkami u góry, jak wcześniej.

## Komendy: uruchomienie, testy, diagnostyka
| Sytuacja | Komenda |
|---|---|
| Pierwsze uruchomienie | `Copy-Item .env.example .env` (w `.env`: `SEED_DEMO_USERS=true`), potem `docker compose up -d --build` |
| Import dróg dla tras (raz) | `docker compose exec backend npm run import:osm` |
| Import / odświeżenie rozkładu MPK | `docker compose exec backend npm run import:gtfs` |
| Dane na żywo (symulator) | `.\scripts\simulate.ps1` (w drugim oknie PowerShell) |
| Test dymny całego systemu | `.\scripts\smoke-test.ps1` (z zgłoszeniem i moderacją: `-WithChat`) |
| Testy jednostkowe backendu | `docker compose exec backend npm test` |
| Testy integracyjne API | `docker compose exec backend npm run test:int` |
| Kontrola tłumaczeń | `docker compose exec frontend npm run check:i18n` |
| Wynik CI | zakładka **Actions** na GitHubie (lub ✓ / ✗ przy commicie) |
| Stan kontenerów / logi | `docker compose ps` / `docker compose logs -f backend` |
| Zmiana `.env` | `docker compose up -d --force-recreate backend` |
| Zmiana zależności | `docker compose up -d --build -V backend` (lub `frontend`) |
| Pełny reset bazy (kasuje dane, drogi i rozkład!) | `docker compose down -v`, potem `up -d` i ponownie `import:osm` oraz `import:gtfs` |
| Zajrzeć do bazy | `docker compose exec db psql -U echomesh -d echomesh -c "\dt"` |

