/*
 * Tabele sieci dróg (graf dla pgRouting). Tworzone przez skrypt importu (IF NOT EXISTS), a nie przez db/init.sql —
 * dzięki temu nie trzeba kasować bazy (down -v), a dane dróg mają osobny cykl życia (import / ponowny import).
 *
 *  road_vertices — wierzchołki grafu = węzły OSM (skrzyżowania i punkty załamania dróg),
 *  road_edges    — krawędzie grafu = odcinki dróg między sąsiednimi węzłami (source -> target)
 *                  z dostępem: pieszo / rowerem w każdą stronę (ulice jednokierunkowe) i "wygodą" dla roweru.
 * Wszystkie geometrie w układzie WGS 84 (SRID 4326), jak w reszcie bazy.
 */
/*
 * Kolumny dostępu (od v2: trasy rowerowe). ALTER … IF NOT EXISTS dopisuje je do tabeli z poprzedniego importu, więc
 * nie trzeba kasować bazy. Wartości domyślne = stan sprzed v2: każdy odcinek dla pieszych, żaden dla rowerów
 * (rowery pojawią się po ponownym `npm run import:osm`). Backend wykonuje to także przy starcie (RoutesService),
 * więc stara baza działa od razu po aktualizacji kodu.
 */
export const ROADS_UPGRADE_SQL = `
ALTER TABLE IF EXISTS road_edges
  ADD COLUMN IF NOT EXISTS foot          BOOLEAN NOT NULL DEFAULT true,   -- pieszo
  ADD COLUMN IF NOT EXISTS bike_forward  BOOLEAN NOT NULL DEFAULT false,  -- rowerem source -> target
  ADD COLUMN IF NOT EXISTS bike_backward BOOLEAN NOT NULL DEFAULT false,  -- rowerem target -> source
  ADD COLUMN IF NOT EXISTS bike_factor   DOUBLE PRECISION NOT NULL DEFAULT 1; -- mnożnik wygody (1 = droga rowerowa)
`;

export const ROADS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS road_vertices (
  id   BIGINT PRIMARY KEY,                 -- id węzła w OpenStreetMap
  geom geometry(Point, 4326) NOT NULL
);

CREATE TABLE IF NOT EXISTS road_edges (
  id         BIGSERIAL PRIMARY KEY,
  osm_way_id BIGINT NOT NULL,              -- z której drogi OSM pochodzi odcinek
  source     BIGINT NOT NULL REFERENCES road_vertices(id),
  target     BIGINT NOT NULL REFERENCES road_vertices(id),
  highway    VARCHAR(30) NOT NULL,         -- typ drogi z OSM (footway, residential…)
  length_m   DOUBLE PRECISION NOT NULL,    -- długość w metrach
  geom       geometry(LineString, 4326) NOT NULL
);
` + ROADS_UPGRADE_SQL;

/** Indeksy zakładamy PO imporcie (szybciej niż aktualizować je przy każdym wstawieniu). */
export const ROADS_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS road_vertices_geom_gix ON road_vertices USING GIST (geom);
CREATE INDEX IF NOT EXISTS road_edges_geom_gix    ON road_edges    USING GIST (geom);
CREATE INDEX IF NOT EXISTS road_edges_source_idx  ON road_edges (source);
CREATE INDEX IF NOT EXISTS road_edges_target_idx  ON road_edges (target);
`;
