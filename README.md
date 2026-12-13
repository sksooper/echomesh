# EchoMesh

**English** | [Polski](README.pl.md)

[![CI](https://github.com/sksooper/echomesh/actions/workflows/ci.yml/badge.svg)](https://github.com/sksooper/echomesh/actions/workflows/ci.yml)
[![CD](https://github.com/sksooper/echomesh/actions/workflows/cd.yml/badge.svg)](https://github.com/sksooper/echomesh/actions/workflows/cd.yml)

A cloud platform for smart monitoring of urban noise and acoustic events (Wrocław, Poland).

A student project built from scratch, step by step — every change is a separate commit.

**Status:** version **v2.0.0** (final) — running on AWS EC2, deployed automatically (CI/CD).

## Stack
- Frontend: React + Vite + TypeScript + Tailwind CSS
- Backend: NestJS (TypeScript), `pg` driver
- Database: PostgreSQL 16 + PostGIS + pgRouting
- Infrastructure: Docker Compose, GitHub Actions (CI/CD), GitHub Container Registry, AWS EC2, Caddy (HTTPS)

## Getting started
```bash
cp .env.example .env
docker compose up --build
```
- App: http://localhost:5173 (system status card)
- API: http://localhost:3000/health

## Useful commands
| Situation | Command |
|---|---|
| Start in the background | `docker compose up -d` |
| Dependencies changed (`package.json`) | `docker compose up -d --build -V` |
| `.env` changed | `docker compose up -d --force-recreate backend` |
| Logs | `docker compose logs -f backend` |
| Reset the database to demo data | `docker compose down -v` (deletes the volume!) |

The `db/init.sql` script runs only on an empty volume — after changing it you need `down -v`.

## API
| Method | Path | Description |
|---|---|---|
| GET | `/health` | API and database status (PostGIS / pgRouting versions) — public |
| POST | `/auth/register` | register a resident account, returns `{ token, user }` — public |
| POST | `/auth/login` | log in, returns `{ token, user }` — public |
| GET | `/auth/me` | the logged-in user (session restore) |
| PATCH | `/auth/password` | `{ currentPassword, newPassword }` — change your own password; returns a new token, old tokens stop working |
| POST | `/chat/report` | noise report `{ message, lat, lng }` — analysis, check against city events, chatbot reply and a noise protection plan (`protection`) |
| POST | `/protection/feedback` | rate a protection plan `{ reportId, helpful, entryIds }` — report author only (someone else's → 404) |
| GET | `/protection/kb` | protection-plan knowledge base with 👍/👎 counts — **analyst** |
| GET | `/chat/reports/mine` | the user's own reports with their statuses |
| GET | `/chat/reports?review=pending` | moderation queue (with report contents) — **analyst** |
| POST | `/routes/walk` | shortest walking route `{ from: { lat, lng }, to: { lat, lng } }` → `{ coordinates, distanceM, durationMin }` |
| GET | `/transit/stops` | public transport stops (from the GTFS import) |
| GET | `/transit/stops/:id/departures` | next departures from a stop (3 h) + transit noise in that hour, the nearest sensor and timetable validity |
| GET | `/transit/segments` | route segments between stops with tram and bus trip counts (3 day types × 24 h) |
| POST | `/routes/quiet` | quiet route on foot or by bike + the shortest one for comparison `{ mode?, from, to, sensitivity?, maxDetour? }` → `{ mode, quiet, direct, detourLimited, … }` |
| GET | `/stats/kpi?hours=24` | KPIs: average noise, sensors online, anomalies, peak hour — **analyst** |
| GET | `/stats/hourly?hours=24&sensorId=1` | hourly averages per sensor (chart data) — **analyst** |
| GET | `/stats/export?hours=24` | CSV report (`;` separator, decimal comma, UTF-8 BOM — opens correctly in Polish Excel) — **analyst** |
| PATCH | `/sensors/:id/status` | `{ status: "active" \| "inactive" \| "maintenance" }` — **admin** |
| GET | `/users` | user list — **admin** |
| PATCH | `/users/:id/role` | `{ role: "resident" \| "analyst" \| "admin" }` — **admin** (you cannot change your own role) |
| PATCH | `/chat/reports/:id/review` | `{ decision: "approved" \| "rejected" }` — **analyst**; approval creates an alert on the map |
| GET | `/sensors` | sensor list with the latest reading and a `stale` flag |
| GET | `/sensors/:id` | a single sensor's details |
| POST | `/measurements` | new measurement `{ "sensorId": 1, "dbLevel": 72.5 }` (public) |
| GET | `/measurements?sensorId=1&hours=24` | a sensor's reading history |
| GET | `/alerts?hours=24&minDb=75&sensorId=2&source=report&limit=50` | alert stream (optional filters; `source`: `measurement` / `report`) |
| GET | `/city-events?scope=current` | city events: `current` (ongoing + scheduled), `active`, `all` |
| GET | `/city-events/:id` | a single event |
| POST | `/city-events` | new event `{ title, startTime, endTime, lat, lng }` — **admin** |
| PATCH | `/city-events/:id` | update selected fields (`lat` and `lng` together) — **admin** |
| DELETE | `/city-events/:id` | delete an event (204) — **admin** |

Validation: `sensorId` ≥ 1 (the sensor must exist and be active), `dbLevel` in the range 0–200.

## Alerts
- A measurement >= `ALERT_THRESHOLD_DB` (75 dB by default) creates an alert (`alertCreated: true` in the `POST /measurements` response).
- Flood protection: at most one alert per sensor within `ALERT_COOLDOWN_SECONDS` (60 s by default).
- Severity: >= 85 dB critical, otherwise a warning (computed in the frontend).

## Data stream simulator
```powershell
.\scripts\simulate.ps1                        # Windows PowerShell, sensors 1-5 every 2 s
.\scripts\simulate.ps1 -Sensors 1,3 -Interval 5
```
```bash
bash scripts/simulate.sh                      # Linux / macOS / Git Bash
SENSORS="1 3" INTERVAL=5 bash scripts/simulate.sh
```
Sensor cards on the home page refresh every 5 s. A reading older than 60 min is grey (stale).

## Map and noise model (frontend)
- Map: Leaflet + OpenStreetMap tiles (© OpenStreetMap contributors, ODbL). Sensor markers are coloured by dB level and pulse when the reading is fresh; grey = no reading or older than 60 min.
- Clicking a sensor on the map or in the list selects it on both sides and pans the map.
- Heat map: an image drawn on a `<canvas>` from an IDW model — `idw = Σ(dB/d²) / Σ(1/d²)` — blended with a 50 dB background; a sensor's influence fades smoothly up to 1500 m (`lib/noise-model.ts`, `lib/heatmap.ts`).
- Layers (sensors / heat map / events / reports / public transport noise / stops) can be toggled in the top-right corner of the map; the legend is in the bottom-left corner.

## City events (CityEvents)
- An event zone is a circle with radius `EVENT_RADIUS_M` (300 m by default) around a point. On the map: ongoing = solid purple line, scheduled = dashed grey.
- An alert from a measurement gets the note "(an event is taking place nearby: …)" when the sensor lies inside the zone of an ongoing event (`CityEventsService.findActiveNear`, distance in metres via `::geography`).
- The noise model adds up to +20 dB in the centre of an ongoing event's zone (decreasing to 1.5 × the radius).
- Example (PowerShell):
```powershell
$e = '{"title":"Test concert","startTime":"2026-11-20T18:00:00Z","endTime":"2026-11-20T22:00:00Z","lat":51.1100,"lng":17.0322}'
Invoke-RestMethod -Method Post -Uri http://localhost:3000/city-events -ContentType application/json -Body $e
```
- Creating, editing and deleting events: `admin` role only.

## Authentication and roles
- Registration creates a **resident** account; the password is hashed with scrypt (random salt). Logging in returns a JWT (HS256, 8 h by default) that the frontend sends as `Authorization: Bearer <token>`.
- Global guards: `AuthGuard` (token → user from the database, on every request) and `RolesGuard`. **Every endpoint requires login** unless it has `@Public()`: `/health`, `/auth/register`, `/auth/login` and `POST /measurements` (the simulator has no account).
- Roles inherit permissions: `admin` ⊃ `analyst` ⊃ `resident`. `@Roles('admin')` lets in administrators only, `@Roles('analyst')` — analysts and administrators. No token = 401, role too low = 403.
- Demo accounts (when `SEED_DEMO_USERS=true`): `mieszkaniec@`, `analityk@` and `admin@echomesh.test` — one per role, for local work and integration tests; the default passwords are in `backend/src/users/demo-users.ts`. The login page does not show them. On the server their passwords must be changed or the accounts deleted — `npm run users` command (see [cloud/README.md](cloud/README.md), in Polish).
- **Password change (v2):** every user changes their password in the account menu (`PATCH /auth/password`: current + new password). All earlier tokens of that account stop working (the `users.password_changed_at` column is compared with the token's `iat` in `AuthGuard`), and the response contains a new token for the current session.
- **Accounts from the server:** `npm run users -- list | create-admin | promote | password | delete-demo` — creating an administrator without any "back door" on the website, with the password typed in hidden.

- `.env` variables: `JWT_SECRET` (a long random string in production), `JWT_EXPIRES_IN_SECONDS`, `SEED_DEMO_USERS`. After a change: `docker compose up -d --force-recreate backend`.
- Granting a role: the **Administration** panel, or from the server `docker compose exec backend npm run users -- promote <email>` (administrator role).
- The simulator still works without logging in (`POST /measurements` is public).

## Noise reports (chatbot)
- A logged-in user clicks **"Report noise"** (top-left corner of the map), describes the noise and **marks the place on the map** (a click or dragging the diamond marker).
- The backend analyses the text with rules (`chatbot/analysis.ts`, PL/EN/UA keywords): whether it is noise, what type (music, renovation, traffic, alarm, firecrackers, voices, animals), outdoors / indoors, when (e.g. "yesterday at 10 pm"), whether the report is credible (e.g. not about the future, not a "test"), and picks 2–3 tips.
- Verification against the event schedule (`ChatbotService.verify`): first **by location** (an ongoing event within `EVENT_RADIUS_M`), then **by a name in the text** (`chatbot/event-matcher.ts`). The result is stored in `chat_reports.status`:

| Status | Meaning | Moderation (`review_status`) |
|---|---|---|
| `planned` | planned noise (an event), report rejected automatically | `none` |
| `needs_info` | the text does not describe noise or is not credible — a request for details | `none` |
| `incident` | a real incident, waiting for an analyst | `pending` |

- Report limit: `CHAT_MAX_REPORTS_PER_HOUR` (10 per user by default; 429 when exceeded).
- The `chat_reports.analysis` field (JSONB) stores the analysis details (noise type, place, notes, `usedLlm`).

### LLM (report analysis)
- When `LLM_API_KEY` is set, the text is analysed by a language model (OpenAI-compatible API, Groq by default: `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS`). **One request per report**, a short English prompt, a 10-minute cache.
- The model returns JSON: whether it is noise, credibility, event name (from the list of ongoing ones), type, place, time, tips. The response is **validated** (unknown fields and values are rejected); the report text goes into the prompt as data inside a `<report>` tag, not as instructions.
- Without a key, on timeout, an HTTP error or an invalid response, the chatbot **falls back to the rules by itself** (fallback mode) — reports always work. After changing `.env`: `docker compose up -d --force-recreate backend`.

### Moderation and alerts from reports
- `incident` reports go to a queue (the **Moderation** tab for analysts and administrators). **Approval**, in a single transaction, sets `review_status = approved` and creates an alert with `source = report` — visible to everyone as a map marker and in the event stream, **without the report text** (privacy). **Rejection** only changes the status.
- A resident sees the state of their reports in the **Reports** tab (planned / needs details / waiting / approved / rejected).

### Noise protection plan (RAG, v2)
The project's second innovation next to LLM report analysis: after a noise report the chatbot attaches a **personal protection plan** based on a **knowledge base** (Retrieval-Augmented Generation). The model does not invent tips — it builds the plan only from selected, verified entries and cites their numbers at every step.
- **Knowledge base** (`backend/src/protection/knowledge-base.ts`): about 20 short tips in PL / EN / UA with sources (WHO guidelines 1999 and 2009, art. 51 of the Polish Code of Petty Offences, Municipal Police 986, building acoustics, EN 352 standard…) and tags: noise type, night / day, indoors / outdoors, scheduled event, horizon (*now* / *for the night* / *if it repeats*). On startup the backend copies the file into the `kb_entries` table (entries removed from the file disappear from the database) — changing tips = editing the file and restarting.
- **Retrieval** (`protection/kb-schema.ts`): hybrid ranking in PostgreSQL — matching tags to the report (noise type, quiet hours 22–6, place, event) + full-text search (`tsvector`, word stems from the report text) + a bonus from user ratings. The best entries go into the plan, at most 2 per horizon.
- **Context:** the noise level from the nearest active sensor (up to 800 m, reading up to 15 min old), or — if there is none — a typical level for the noise type; the end of an ongoing event.
- **Generation** (`protection/plan-llm.ts`): when the LLM works, the model receives the context and numbered entries and returns JSON with steps in the user's language. The response is checked (known horizons, length, **every step must point to an existing entry**); otherwise (or without a key) the plan comes from rules — each entry is one step.
- **Exposure calculator** (frontend, `lib/exposure.ts`): toggles for measures (closed window −15 dB, a room on the quiet side −7 dB, earplugs −20 dB, white noise — masks) recalculate the estimated level at the ear and compare it with the WHO recommendation (30 dB at night in the bedroom, 35 dB during the day). Measures recommended in the plan are pre-selected. This is an approximation, not a measurement.
- **👍 / 👎 ratings** under the plan (`POST /protection/feedback`, `kb_feedback` table) change the ranking of entries; the administrator sees the knowledge base with rating counts in the **Administration** tab.

### Voice
- The chat window has a **"Speak instead of typing"** button (speech recognition, Web Speech API) and a **"Read replies aloud"** option (speech synthesis). Works in browsers that support the Web Speech API (Chrome / Edge / Safari); elsewhere the button is hidden.

## Walking and cycling routes
- **Importing roads from OpenStreetMap** (once, needs internet access in the container): `docker compose exec backend npm run import:osm`. Through the Overpass API the script downloads roads and paths accessible to pedestrians plus all cycleways in the `OSM_BBOX` area (the whole of Wrocław by default; downloaded in tiles of about 0.1°, one after another), builds a graph (`road_vertices` = OSM nodes, `road_edges` = segments between neighbouring nodes) and saves it in a single transaction; running it again replaces the data. Every downloaded tile goes straight into an on-disk cache (`/tmp/echomesh-osm` in the container): if the import breaks halfway (e.g. an overloaded Overpass server), the next run takes the finished tiles from disk and downloads only the missing ones; after a successful database write the cache is cleared, so the next import fetches fresh data. The tables are created by the script (`IF NOT EXISTS`), so there is no need to wipe the database. Minor roads that add nothing to city routes but multiply the graph size are skipped: access roads inside housing estates and to garages (`highway=service`), field tracks (`track`) and separately drawn sidewalks and crossings (`footway=sidewalk|crossing`) — the pedestrian then walks along the street itself.
- **`POST /routes/walk`**: a point is "snapped" to the nearest graph vertex (GIST index, `<->` operator; further than 500 m from a road → 400), then `pgr_dijkstra` (pgRouting) computes the shortest route on an undirected graph. Only edges inside a rectangle around the start and the destination go into the algorithm, so the query does not load the whole network. Time = distance at 5 km/h. No imported roads → 503, points not connected → 404.
- In the frontend: the **Route** tab — points A and B are picked by clicking on the map, the result (distance, time) is shown in the panel and as a blue line on the map.
- **By bike (v2):** during import every segment gets, from OSM tags (`scripts/bike.ts`, tests `bike.test.ts`): `foot` (walkable or not), `bike_forward` / `bike_backward` (rideable in the drawing direction of the road and against it — one-way streets, roundabouts, contraflow lanes `oneway:bicycle=no` / `cycleway=opposite_lane`) and `bike_factor` — "comfort" as a length multiplier: cycleway or bike lane 1.0–1.05, residential street 1.2, busy `primary` 1.8, sidewalk with bikes allowed 1.4; steps and `bicycle=no/dismount` excluded. A bike route is Dijkstra on a **directed** graph (`cost` / `reverse_cost`, −1 = forbidden), so it avoids riding against traffic and prefers cycleways; time is computed for 15 km/h (on foot 5 km/h). The columns are added to an existing table (`ALTER … ADD COLUMN IF NOT EXISTS`, also on backend startup), but **cycleways appear only after running `npm run import:osm` again**.
- Limitations: a point is snapped to a node, not to an arbitrary spot on a segment. `POST /routes/walk` returns only the shortest route; the noise-aware route is `POST /routes/quiet` (below).

## Public transport (GTFS, v2)
- **Importing the MPK timetable** (needs internet access in the container): `docker compose exec backend npm run import:gtfs`. The script queries Wrocław's open data API (`api.open-data.cui.wroclaw.pl/od2/6/` — a list of GTFS archives published weekly, often in advance), downloads the newest ones one by one and picks the one **valid today** (dates from `feed_info.txt` / `calendar.txt`). When the same file is already in the database it finishes immediately — so it can run daily; `-- --force` forces a re-import. Without internet you can provide a file: `docker compose cp gtfs.zip backend:/tmp/gtfs.zip`, then `docker compose exec backend npm run import:gtfs -- /tmp/gtfs.zip`. The import replaces the previous timetable in a single transaction.
- **Processing** (`backend/src/transit/`): a custom ZIP reader (`zip.ts`, no dependencies) and a CSV parser; `gtfs.ts` builds three tables from `stops / routes / trips / stop_times / calendar / shapes`: `transit_stops`, `transit_departures` (line, direction, departure minute, weekday mask — the same departure on different days is one row) and `transit_segments` (the segment between consecutive stops, cut from the route shape and simplified with the Douglas-Peucker algorithm, with tram and bus trip counts for every hour of a weekday, Saturday and Sunday). Exceptions from `calendar_dates.txt` (holidays) are skipped — we count a "typical week"; after the validity date the timetable keeps working this way and the interface warns about it.
- **Transit noise** (`transit/noise.ts`, `frontend/src/lib/transit-noise.ts`): a simplified energy model `LAeq,1h = 10·log10((n_trams·10^(84/10) + n_buses·10^(80/10)) / 3600)` — each pass is a portion of energy at a SEL level (about 84 dB for a tram, 80 dB for a bus, about 10 m from the track). E.g. 20 trams per hour ≈ 61 dB. It is an estimate for comparing streets and hours (without cars), not a measurement.
- **On the map:** the **"Public transport noise"** layer — route segments in dB-scale colours (trams with a thicker line) for the selected day type and hour (a slider in the layers panel; now by default); the **"Stops"** layer (visible when zoomed in) — clicking a stop shows the next departures with lines and directions, transit noise in that hour and the reading of the nearest sensor (up to 300 m). Both layers are off by default, and their data is fetched the first time they are turned on.

## Deployment: AWS EC2 and CD (v2)
- The application runs on an **AWS EC2** server (Ubuntu 24.04, Docker Compose) under a domain with HTTPS (Caddy + Let's Encrypt); the frontend and the API share one address (`https://domain/` and `https://domain/api/…`), the database and the backend have no public ports.
- **CD** (`.github/workflows/cd.yml`): after a green CI run on `main`, GitHub Actions builds the production images (`backend/Dockerfile.prod`, `frontend/Dockerfile.prod`), publishes them to GitHub Container Registry tagged with the short commit hash, deploys over SSH with the `cloud/deploy.sh` script (healthcheck, automatic return to the previous version), runs an HTTPS smoke test and rolls the deployment back on failure. Deployment history: the **Environments → production** tab on GitHub.
- Step-by-step guide (AWS account, DuckDNS domain, GitHub secrets, data import, server maintenance, local rehearsal): **[cloud/README.md](cloud/README.md)** (in Polish).

## Tests and CI
- **Unit tests:** `docker compose exec backend npm test` — the built-in `node:test` runner, no extra dependencies. Covers pure modules: passwords, JWT, roles, report analysis, event matching, LLM response validation, the knowledge base and noise protection plan, the ZIP reader, the GTFS parser and picking the valid archive from the API, the transit noise model, the road graph, the Overpass query and tile cache, the quiet route cost and CSV (`*.test.ts` files next to the code).
- **Integration tests:** `docker compose exec backend npm run test:int` — the `backend/src/integration/*.int-test.ts` files send real HTTP requests to the running backend (and it to the PostGIS / pgRouting database): registration and login, password change, roles and tokens, measurements and alerts, events, the full "report → moderation → alert" path, the protection plan and its ratings, GTFS stops and departures, walking and quiet routes, analytics and CSV. They need the demo accounts (`SEED_DEMO_USERS=true`), a road network and a timetable. They leave harmless traces in the database (`*@echomesh.test` accounts, measurements, an approved test report); test events are removed afterwards.
- **Test road network:** `docker compose exec backend npm run seed:test-roads` creates an artificial street grid around the Market Square — only when there are no roads in the database yet (usually unnecessary locally, since there is `import:osm`). Similarly `npm run seed:test-transit` creates a small test timetable (3 stops, a tram and a bus around the clock) — only when no real one has been imported.
- **CI (GitHub Actions, `.github/workflows/ci.yml`):** on every push to `main` and every pull request three jobs run: *Backend — build and unit tests* (`npm ci`, build, unit tests), *Frontend — translations, type check and build* (translation completeness, type check and `vite build`) and *API integration tests* (`docker compose up` of the database and backend, test road network and timetable, `npm run test:int`; container logs on failure). Results are visible in the **Actions** tab and as ✓ / ✗ next to the commit; the badges at the top of this README show the state of CI and of the latest deployment (CD).
- Dependencies are locked in `package-lock.json` (backend and frontend), so CI and Docker install exactly the same versions (`npm ci`).

## Quiet routes
- **`POST /routes/quiet`**: `{ "mode": "walk|bike", "from": {…}, "to": {…}, "sensitivity": "low|medium|high", "maxDetour": 0.5 }` (fields other than `from`/`to` are optional; `maxDetour`: 0.25 / 0.5 / 1 = +25% / +50% / +100%, `null` = no limit). Returns `quiet` (the quiet route) and `direct` (the shortest one for comparison); each has `coordinates`, `distanceM`, `durationMin`, `avgDb`, `maxDb`.
- **The noise model in SQL** (`routes/noise-sql.ts`) is the same maths as the heat map in the frontend: IDW from the latest readings of active sensors (fresh ones, `STALE_MINUTES`), blended with a 50 dB background (1500 m range), plus up to +20 dB around ongoing events. The level is computed at the midpoint of every edge and stored in the temporary table `route_edges` (one transaction = one model for all route variants).
- **Edge cost:** `length × (1 + sensitivity × ((dB − 50) / 10)²)`; sensitivity: low = 1, medium = 2.5, high = 6; quieter than the background gets no bonus. `pgr_dijkstra` computes the route with this cost.
- **Detour limit:** if the quiet route is longer than the shortest × (1 + `maxDetour`), sensitivity is halved (up to 5 times); if that does not help, the shortest route is returned (`sensitivityUsed = 0`). The `detourLimited` flag says the limit kicked in.
- In the frontend (the **Route** tab): an **On foot / By bike** switch, sensitivity and detour limit selection, the quiet route (blue) and the shortest one (grey, dashed) on the map, and a comparison table (distance, time, average and maximum noise).
- The pure parts of the logic (`routes/quiet.ts`: cost, detour limit, sensitivity choice) and DTO validation are covered by tests: `docker compose exec backend npm test`.

## Analytics and administration
- After logging in the header shows a view switch: **Map** (everyone), **Analytics** (analysts and administrators), **Administration** (administrators only).
- **Analytics:** KPI cards for the selected range (6 h – 7 days), a chart of hourly averages (Recharts; all sensors or one — then with an average and a maximum line) with the 75 dB alert threshold marked, and an **Export CSV** button.
- **Administration:** changing a sensor's status (active / inactive / maintenance; an inactive one accepts no measurements), the user list with role changes (you cannot change your own role, so there is always at least one administrator) and the city events database (adding, editing, deleting — events appear on the map immediately).
- Permissions are enforced by the backend (`@Roles`); the views in the interface only reflect them.

## Languages and theme
- **Three interface languages: Polish (default), English and Ukrainian.** The PL / EN / UA switch is in the header and on the login screen; the change applies instantly, without reloading the page, and the browser remembers the choice (`localStorage`). All interface texts are translated, as well as date and number formats (`61,5 dB` / `61.5 dB`), the map licence caption and the language of speech recognition and read-aloud in the chat.
- **How it works (`frontend/src/i18n/`):** a small custom implementation without libraries. The translation key is the Polish text: in code `t('Wyloguj')`, and the `locales/en.json` and `locales/uk.json` dictionaries map it to other languages (no entry = the Polish text). Placeholders in curly braces: `t('Moderacja ({n})', { n: 3 })`; `tx()` lets you insert a React element into a sentence (e.g. bold text), and `tk()` marks a key in constants that is translated only when displayed.
- **Translation check:** `npm run check:i18n` (the `frontend/scripts/check-i18n.mjs` script, also in CI) collects all keys from the code and checks that each one has an EN and a UA translation with the same `{…}` placeholders; a missing translation stops CI.
- **Light and dark theme:** the sun / moon button next to the language switch. On the first visit the theme follows the system settings, later the user's choice. The dark theme needed no changes in components: Tailwind colours are read from CSS variables, which have an inverted scale in the dark theme (`tailwind.config.js`); OSM map tiles are inverted with a CSS filter, while markers, zones and the heat map keep their true colours.
- **Backend texts in the interface language:** the frontend sends an `Accept-Language` header (`pl` / `en` / `uk`) with every request, and the backend (`backend/src/i18n/`, the same "Polish text = key" rule, `en.ts` and `uk.ts` dictionaries) answers in that language: alert descriptions, the chatbot's reply and tips (including LLM tips — the prompt specifies the language), CSV export headers. An alert description is built on read (from the noise level, the event that was taking place near the sensor at the time, or the noise type from the report), so old alerts change language too. No header = Polish. API error messages stay technical (in English) — the interface shows its own translated texts. The completeness of the backend dictionaries is checked by the `i18n.test.ts` unit test.

## Phone and tablet layout
- **Header:** on a narrow screen only the logo, the system status dot and the ☰ menu button are visible (views, status, language, theme, password change, logout); from tablet width everything is in the header.
- **Panel tabs** are a grid of "icon + short label" with full names — they fit at once in every language, without horizontal scrolling; the number of reports awaiting moderation is a badge on the icon.
- **Phone:** the map fills the whole screen, the tabs are in the bottom navigation bar, and the selected tab slides up from the bottom as a panel over the map (tapping the tab again or ✕ hides it; while picking a point on the map the panel disappears by itself). Map layers and the legend are hidden under the **Layers** button (also in landscape orientation).
- **Desktop (from 1024 px):** a fixed side panel with tabs at the top.

## Commands: running, testing, diagnostics
| Situation | Command |
|---|---|
| First run | `Copy-Item .env.example .env` (in `.env`: `SEED_DEMO_USERS=true`), then `docker compose up -d --build` |
| Import roads for routing (once) | `docker compose exec backend npm run import:osm` |
| Import / refresh the MPK timetable | `docker compose exec backend npm run import:gtfs` |
| Live data (simulator) | `.\scripts\simulate.ps1` (in a second PowerShell window) |
| Smoke test of the whole system | `.\scripts\smoke-test.ps1` (with a report and moderation: `-WithChat`) |
| Backend unit tests | `docker compose exec backend npm test` |
| API integration tests | `docker compose exec backend npm run test:int` |
| Translation check | `docker compose exec frontend npm run check:i18n` |
| CI result | the **Actions** tab on GitHub (or ✓ / ✗ next to the commit) |
| Container state / logs | `docker compose ps` / `docker compose logs -f backend` |
| `.env` changed | `docker compose up -d --force-recreate backend` |
| Dependencies changed | `docker compose up -d --build -V backend` (or `frontend`) |
| Full database reset (deletes data, roads and timetable!) | `docker compose down -v`, then `up -d` and `import:osm` plus `import:gtfs` again |
| Look into the database | `docker compose exec db psql -U echomesh -d echomesh -c "\dt"` |
