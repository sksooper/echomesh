-- Rozszerzenia: PostGIS (dane przestrzenne) i pgRouting (wyznaczanie tras po grafie)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgrouting;

-- ===== Schemat podstawowy (opis projektu, pkt 8) =====
-- Wszystkie geometrie w układzie WGS 84 (SRID 4326).

CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(200) NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           VARCHAR(20) NOT NULL DEFAULT 'resident'
                 CHECK (role IN ('resident', 'analyst', 'admin')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- ostatnia zmiana hasła: tokeny wystawione wcześniej przestają działać
  password_changed_at TIMESTAMPTZ
);

CREATE TABLE sensors (
  id        SERIAL PRIMARY KEY,
  name      VARCHAR(100) NOT NULL,
  location  geometry(Point, 4326) NOT NULL,
  status    VARCHAR(20) NOT NULL DEFAULT 'active'
            CHECK (status IN ('active', 'inactive', 'maintenance'))
);
-- indeks GIST przyspiesza zapytania przestrzenne (np. czujniki w promieniu)
CREATE INDEX sensors_location_gix ON sensors USING GIST (location);

CREATE TABLE measurements (
  id          BIGSERIAL PRIMARY KEY,
  sensor_id   INT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  db_level    NUMERIC(5,2) NOT NULL CHECK (db_level BETWEEN 0 AND 200),
  "timestamp" TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- indeks złożony pod najczęstsze zapytanie: "ostatnie odczyty danego czujnika"
CREATE INDEX measurements_sensor_time_idx ON measurements (sensor_id, "timestamp" DESC);

CREATE TABLE alerts (
  id          SERIAL PRIMARY KEY,
  sensor_id   INT NOT NULL REFERENCES sensors(id) ON DELETE CASCADE,
  level       NUMERIC(5,2),
  description TEXT NOT NULL,
  -- skąd alert: z pomiaru czujnika czy ze zgłoszenia mieszkańca (dojdzie w module chatbota)
  source      VARCHAR(20) NOT NULL DEFAULT 'measurement'
              CHECK (source IN ('measurement', 'report')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX alerts_created_idx ON alerts (created_at DESC);

CREATE TABLE city_events (
  id         SERIAL PRIMARY KEY,
  title      VARCHAR(200) NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time   TIMESTAMPTZ NOT NULL,
  geometry   geometry(Geometry, 4326) NOT NULL,
  CHECK (end_time > start_time)
);
CREATE INDEX city_events_geometry_gix ON city_events USING GIST (geometry);
CREATE INDEX city_events_time_idx ON city_events (start_time, end_time);

-- ===== Zgłoszenia mieszkańców (chatbot) =====
CREATE TABLE chat_reports (
  id               SERIAL PRIMARY KEY,
  user_id          INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message          TEXT NOT NULL,
  -- czy zgłoszenie opisuje hałas i wygląda wiarygodnie (nie "błąd ludzki")
  is_verified      BOOLEAN NOT NULL DEFAULT false,
  -- wynik automatycznej weryfikacji: incident (czeka na moderację), planned (zaplanowane wydarzenie), needs_info (prośba o doprecyzowanie)
  status           VARCHAR(20) NOT NULL CHECK (status IN ('incident', 'planned', 'needs_info')),
  location         geometry(Point, 4326) NOT NULL,
  occurred_at      TIMESTAMPTZ NOT NULL,
  matched_event_id INT REFERENCES city_events(id) ON DELETE SET NULL,
  -- szczegóły analizy: typ hałasu, miejsce (na zewnątrz / w budynku), uwagi, informacja o użyciu LLM
  analysis         JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- moderacja: none (nie dotyczy), pending (czeka na analityka), approved / rejected
  review_status    VARCHAR(20) NOT NULL DEFAULT 'none'
                   CHECK (review_status IN ('none', 'pending', 'approved', 'rejected')),
  reviewed_by      INT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX chat_reports_location_gix ON chat_reports USING GIST (location);
CREATE INDEX chat_reports_user_idx ON chat_reports (user_id, created_at DESC);
-- indeks częściowy: kolejka moderacji to tylko niewielki ułamek wszystkich zgłoszeń
CREATE INDEX chat_reports_pending_idx ON chat_reports (created_at) WHERE review_status = 'pending';

-- Alert może pochodzić ze zgłoszenia mieszkańca: wtedy nie ma czujnika, jest za to zgłoszenie i miejsce.
ALTER TABLE alerts
  ADD COLUMN report_id INT REFERENCES chat_reports(id) ON DELETE CASCADE,
  ADD COLUMN location  geometry(Point, 4326),
  ALTER COLUMN sensor_id DROP NOT NULL,
  ADD CONSTRAINT alerts_sensor_required CHECK (source <> 'measurement' OR sensor_id IS NOT NULL);
-- jedno zgłoszenie tworzy najwyżej jeden alert
CREATE UNIQUE INDEX alerts_report_unique ON alerts (report_id) WHERE report_id IS NOT NULL;

-- ===== Dane demonstracyjne =====
-- Uwaga: ST_MakePoint(długość, szerokość) — najpierw lng (X), potem lat (Y).

INSERT INTO sensors (name, location) VALUES
  ('Rynek',            ST_SetSRID(ST_MakePoint(17.0322, 51.1100), 4326)),
  ('Dworzec Główny',   ST_SetSRID(ST_MakePoint(17.0360, 51.0990), 4326)),
  ('Most Grunwaldzki', ST_SetSRID(ST_MakePoint(17.0580, 51.1115), 4326)),
  ('Park Południowy',  ST_SetSRID(ST_MakePoint(17.0200, 51.0850), 4326)),
  ('Hala Stulecia',    ST_SetSRID(ST_MakePoint(17.0770, 51.1068), 4326));

-- doba odczytów co 10 minut (losowe 40–75 dB)
INSERT INTO measurements (sensor_id, db_level, "timestamp")
SELECT s.id,
       round((40 + random() * 35 + (s.id % 3) * 3)::numeric, 2),
       now() - (g || ' minutes')::interval
FROM sensors s, generate_series(0, 1440, 10) g;

INSERT INTO city_events (title, start_time, end_time, geometry) VALUES
  ('Koncert na Rynku',            now() - interval '1 hour',  now() + interval '4 hours',
     ST_SetSRID(ST_MakePoint(17.0322, 51.1100), 4326)),
  ('Remont ul. Świdnickiej',      now() - interval '2 days',  now() + interval '5 days',
     ST_SetSRID(ST_MakePoint(17.0300, 51.1045), 4326)),
  ('Festiwal przy Hali Stulecia', now() + interval '1 day',   now() + interval '1 day 6 hours',
     ST_SetSRID(ST_MakePoint(17.0770, 51.1068), 4326));

-- kilka alertów demonstracyjnych z historycznych pomiarów powyżej progu 75 dB
INSERT INTO alerts (sensor_id, level, description, source, created_at)
SELECT sensor_id, db_level, 'Przekroczono próg 75 dB: ' || round(db_level, 1)::text || ' dB', 'measurement', "timestamp"
FROM measurements
WHERE db_level > 75
ORDER BY "timestamp" DESC
LIMIT 8;
