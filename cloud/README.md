# EchoMesh w chmurze: AWS EC2 + CI/CD

Ten katalog zawiera wszystko, czego potrzeba do uruchomienia EchoMesh na serwerze **AWS EC2** z HTTPS
i do **ciągłego wdrażania** (Continuous Deployment) z GitHub Actions.

| Plik | Do czego służy |
|---|---|
| `docker-compose.prod.yml` | usługi produkcyjne: baza (PostGIS + pgRouting), backend, `web` (frontend + Caddy), opcjonalny symulator czujników |
| `Caddyfile` | serwer WWW Caddy: automatyczny certyfikat HTTPS (Let's Encrypt), frontend i API pod jednym adresem (`/api/*` → backend) |
| `deploy.sh` | wdrożenie na serwerze: pobranie obrazów, restart, sprawdzenie zdrowia, automatyczne wycofanie |
| `setup-server.sh` | jednorazowe przygotowanie świeżej maszyny: Docker, swap, limity logów, codzienne odświeżanie rozkładu jazdy (cron 04:15) |
| `production.env.example` | wzór pliku `.env` na serwerze (sekrety zostają na serwerze) |

Obrazy produkcyjne budują `backend/Dockerfile.prod` (kompilacja TypeScript, tylko zależności produkcyjne,
użytkownik bez roota) i `frontend/Dockerfile.prod` (build Vite + Caddy).

## Jak to działa

```
git push (main)
   │
   ▼
CI  (.github/workflows/ci.yml)   testy jednostkowe, tłumaczenia, typy, build, testy integracyjne API
   │ zielone?
   ▼
CD  (.github/workflows/cd.yml)
   1. Build and push Docker images  → ghcr.io/sksooper/echomesh/backend:<hash>, …/web:<hash>
   2. Deploy to AWS EC2             → SSH: pliki z cloud/ + deploy.sh <hash>
                                       (healthcheck backendu; gdy nie wstanie — powrót do poprzedniej wersji)
   3. Smoke test over HTTPS         → https://DOMENA/api/health i strona główna
   4. Roll back                     → tylko gdy test dymny się nie powiódł
```

Na serwerze działają 3–4 kontenery; z internetu dostępne są tylko porty 80/443 (Caddy), baza i backend
są wyłącznie w wewnętrznej sieci Dockera. Obrazy mają tag = skrót hasha commita, więc zawsze wiadomo,
która wersja działa (`cat ~/echomesh/.current-tag`), a `deploy.sh` pamięta też poprzednią.

## Koszty (AWS Free Tier)

- Konto założone **od 15.07.2025**: plan darmowy z kredytami na 6 miesięcy; darmowe m.in. `t3.micro`
  i `t3.small` — **polecam `t3.small` (2 GB RAM)**.
- Konto starsze: 12 miesięcy darmowego `t2.micro` / `t3.micro` (1 GB RAM — wystarczy dzięki 2 GB swap).
- Dysk gp3 do 30 GB i publiczny adres IPv4 (Elastic IP przypięty do działającej maszyny) mieszczą się w darmowym limicie.
- Po zakończeniu projektu: **Terminate instance** i **Release Elastic IP** (nieprzypięty adres jest płatny).
- Warto ustawić w AWS Billing alert budżetu (np. 1 USD).

## Pierwsze uruchomienie (raz)

1. **Maszyna EC2** (region `eu-central-1` Frankfurt): Ubuntu Server 24.04 LTS (x86_64), `t3.small` lub
   `t3.micro`, nowa para kluczy (`.pem`), dysk 20 GB gp3. Security group: **SSH 22, HTTP 80, HTTPS 443**
   z `0.0.0.0/0` (SSH musi być dostępny dla GitHub Actions; logowanie wyłącznie kluczem).
2. **Elastic IP**: przydziel adres i przypnij do maszyny (stały adres po restarcie).
3. **Domena**: na [duckdns.org](https://www.duckdns.org) zaloguj się (np. kontem GitHub), utwórz subdomenę
   (np. `echomesh-wro.duckdns.org`) i wpisz w niej Elastic IP.
4. **Serwer**: zaloguj się (`ssh -i klucz.pem ubuntu@ELASTIC_IP`) i uruchom
   `curl -fsSL https://raw.githubusercontent.com/sksooper/echomesh/main/cloud/setup-server.sh -o setup-server.sh`
   i `bash setup-server.sh`; na końcu musi pojawić się `Gotowe…` i wersje Dockera. Potem wyloguj się i zaloguj ponownie.
5. **`.env` na serwerze**: `nano ~/echomesh/.env` — treść z `production.env.example`; sekrety wygeneruj
   poleceniem `openssl rand -hex 24`. W `DOMAIN` wpisz domenę z DuckDNS.
6. **Klucz do wdrożeń** (osobny, tylko dla GitHub Actions) — na serwerze:
   `ssh-keygen -t ed25519 -f ~/.ssh/github-deploy -N "" -C github-actions && cat ~/.ssh/github-deploy.pub >> ~/.ssh/authorized_keys && cat ~/.ssh/github-deploy`;
   skopiuj wypisany klucz prywatny, a potem usuń go z serwera: `rm ~/.ssh/github-deploy`.
7. **GitHub** → *Settings → Environments → New environment* `production`:
   - *Environment secrets*: `EC2_HOST` (Elastic IP), `EC2_USER` (`ubuntu`), `EC2_SSH_KEY` (klucz z pkt 6, razem z liniami BEGIN/END);
   - *Environment variables*: `DOMAIN` (np. `echomesh-wro.duckdns.org`).
8. **Pierwsze wdrożenie**: push na `main` (albo *Actions → CD → Run workflow*). Po kilku minutach aplikacja działa pod `https://DOMENA`.
9. **Dane** (raz, na serwerze):
   ```bash
   cd ~/echomesh
   # drogi do tras (całe miasto); import potrzebuje więcej pamięci niż działający backend (limit 384 MB)
   docker compose -f docker-compose.prod.yml exec -e NODE_OPTIONS=--max-old-space-size=1024 backend npm run import:osm
   docker compose -f docker-compose.prod.yml exec backend npm run import:gtfs   # rozkład MPK
   ```

## Konta: własny administrator i konta demo

Administratora tworzy się **wyłącznie z serwera** (przez SSH) — na stronie nie ma żadnej „furtki”.
Hasło wpisuje się ukryte (bez echa), więc nie trafia do historii poleceń ani logów. Wymagania: min. 12 znaków,
mała i wielka litera, cyfra.

```bash
cd ~/echomesh
C="docker compose -f docker-compose.prod.yml exec backend npm run users --"
$C list                                       # konta i role
$C create-admin twoj@email.pl "Imię Nazwisko"  # nowy administrator (zapyta o hasło)
$C promote twoj@email.pl                       # albo: zarejestruj się na stronie i nadaj sobie rolę
$C password admin@echomesh.test               # nowe hasło (np. dla kont demo); stare sesje wygasają
$C delete-demo                                 # usuwa konta *@echomesh.test (najpierw własny admin!)
```

Konta demonstracyjne (`SEED_DEMO_USERS=true`) mają hasła zapisane w publicznym repozytorium — **przed
pokazaniem aplikacji zmień je** (`password`). Po prezentacji: własny administrator → sprawdź logowanie →
`SEED_DEMO_USERS=false` w `.env` i `up -d --force-recreate backend` → `delete-demo` (usuwa też zgłoszenia tych kont).
`delete-demo` odmówi, jeśli nie ma innego administratora.

## Codzienna obsługa (na serwerze, w `~/echomesh`)

| Sytuacja | Polecenie |
|---|---|
| Stan usług | `docker compose -f docker-compose.prod.yml ps` |
| Logi backendu / Caddy | `docker compose -f docker-compose.prod.yml logs -f backend` / `… logs -f web` |
| Działająca wersja | `cat .current-tag` (poprzednia: `cat .previous-tag`) |
| Ręczne wycofanie | `bash deploy.sh --rollback` |
| Konta (admin, hasła, demo) | `docker compose -f docker-compose.prod.yml exec backend npm run users -- list` (patrz wyżej) |
| Zmiana `.env` | `docker compose -f docker-compose.prod.yml up -d --force-recreate backend` |
| Kopia bazy | `docker compose -f docker-compose.prod.yml exec -T db pg_dump -U echomesh echomesh \| gzip > backup.sql.gz` |
| Odświeżenie rozkładu (robi to też cron codziennie o 04:15; log: `gtfs-import.log`) | `docker compose -f docker-compose.prod.yml exec backend npm run import:gtfs` |
| Pamięć / dysk | `free -h` / `df -h` |

## Próba lokalna (przed AWS)

Obrazy produkcyjne i konfigurację Caddy można sprawdzić na własnym komputerze (osobny projekt Compose
`echomesh-prod`, porty 8080/8443, certyfikat lokalny Caddy — przeglądarka ostrzeże, to normalne):

```powershell
docker build -f backend/Dockerfile.prod -t echomesh-local/backend:test backend
docker build -f frontend/Dockerfile.prod -t echomesh-local/web:test frontend
docker compose -p echomesh-prod -f cloud/docker-compose.prod.yml --env-file <plik ze zmiennymi> up -d
```

Plik ze zmiennymi: `IMAGE_REPO=echomesh-local`, `IMAGE_TAG=test`, `DOMAIN=localhost`, `HTTP_PORT=8080`,
`HTTPS_PORT=8443`, `ENV_FILE=../.env`, `INIT_SQL=../db/init.sql`, `SIMULATE_SH=../scripts/simulate.sh`.
Potem `https://localhost:8443`; sprzątanie: to samo polecenie z `down -v` zamiast `up -d`.

## Bezpieczeństwo

- Sekrety: hasła i klucze tylko w `~/echomesh/.env` na serwerze; GitHub zna wyłącznie klucz SSH do wdrożeń
  (sekret środowiska `production`). Obrazy pobierane są tymczasowym tokenem przebiegu CD.
- Baza i backend nie mają portów publicznych; SSH tylko kluczem; aktualizacje bezpieczeństwa Ubuntu
  instalują się automatycznie (`unattended-upgrades`).
- `POST /measurements` jest publiczne (symulator / czujniki) — w prawdziwym wdrożeniu czujniki dostałyby własne klucze API.
