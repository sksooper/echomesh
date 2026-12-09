/** Tabele komunikacji miejskiej (z importu GTFS). Tworzone przy starcie backendu i przez import — bez danych są puste. */
export const TRANSIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS transit_stops (
  id       TEXT PRIMARY KEY,
  code     TEXT NOT NULL,
  name     TEXT NOT NULL,
  location geometry(Point, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS transit_stops_location_idx ON transit_stops USING GIST (location);

-- odjazdy: jeden wiersz = linia + kierunek + godzina z przystanku; days = maska dni tygodnia (bit 0 = pon … bit 6 = niedz)
CREATE TABLE IF NOT EXISTS transit_departures (
  stop_id  TEXT NOT NULL,
  route    TEXT NOT NULL,
  mode     TEXT NOT NULL CHECK (mode IN ('tram', 'bus')),
  headsign TEXT NOT NULL,
  dep_min  SMALLINT NOT NULL,   -- minuty od północy dnia kursu (po północy > 1440)
  days     SMALLINT NOT NULL
);
CREATE INDEX IF NOT EXISTS transit_departures_stop_idx ON transit_departures (stop_id, dep_min);

-- odcinki między kolejnymi przystankami; tram / bus = liczba przejazdów: 3 typy dni × 24 godziny
CREATE TABLE IF NOT EXISTS transit_segments (
  id        SERIAL PRIMARY KEY,
  from_stop TEXT NOT NULL,
  to_stop   TEXT NOT NULL,
  geom      geometry(LineString, 4326) NOT NULL,
  tram      SMALLINT[] NOT NULL,
  bus       SMALLINT[] NOT NULL
);
CREATE INDEX IF NOT EXISTS transit_segments_from_idx ON transit_segments (from_stop);
CREATE INDEX IF NOT EXISTS transit_segments_to_idx ON transit_segments (to_stop);

-- jeden wiersz: skąd i kiedy zaimportowano rozkład i do kiedy jest ważny
CREATE TABLE IF NOT EXISTS transit_feed (
  id          BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  valid_from  DATE,
  valid_to    DATE,
  source      TEXT NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
