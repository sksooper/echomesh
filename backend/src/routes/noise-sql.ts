import { BACKGROUND_DB } from './quiet';

/*
 * Model hałasu policzony w SQL dla każdej krawędzi grafu. To DOKŁADNIE ta sama matematyka co w modelu na frontendzie
 * (frontend/src/lib/noise-model.ts), więc trasa omija te same miejsca, które użytkownik widzi na termicznej mapie:
 *
 *   1. IDW z odczytów czujników:  idw = Σ(dB / d²) / Σ(1 / d²)   (tylko aktywne czujniki ze świeżym odczytem),
 *   2. zmieszanie z tłem:         db = 50 + (idw − 50) × max(0, 1 − najbliższy_czujnik / 1500 m),
 *   3. narzut wokół trwających wydarzeń: + 20 dB × max(0, 1 − odległość / (1,5 × promień strefy)), bierzemy najsilniejszy.
 *
 * Hałas liczymy w środku krawędzi (ST_LineInterpolatePoint). Odległość w metrach liczymy przybliżeniem równoprostokątnym
 * (111 194,93 m na stopień = promień Ziemi 6 371 000 m × π/180) — tak samo jak distanceM() na froncie.
 */

/** Zasięg wpływu czujnika (m) — dalej poziom wraca do tła. */
export const MAX_INFLUENCE_M = 1500;
/** O ile dB wydarzenie podnosi hałas w środku swojej strefy i jak daleko (w promieniach strefy) sięga. */
export const EVENT_BOOST_DB = 20;
export const EVENT_REACH = 1.5;
const METERS_PER_DEGREE = 111_194.93;

// Odległość w metrach między (lat1, lng1) a (lat2, lng2) jako wyrażenie SQL
const distanceSql = (lat1: string, lng1: string, lat2: string, lng2: string) =>
  `sqrt(power((${lat1} - ${lat2}) * ${METERS_PER_DEGREE}, 2) + power((${lng1} - ${lng2}) * ${METERS_PER_DEGREE} * cos(radians((${lat1} + ${lat2}) / 2)), 2))`;

/**
 * Tymczasowa tabela route_edges: krawędzie z prostokąta wokół startu i celu wraz z poziomem hałasu `db`.
 * Żyje do końca transakcji (ON COMMIT DROP), więc kilka wywołań pgr_dijkstra (najkrótsza trasa, cicha trasa dla
 * kolejnych wrażliwości) korzysta z jednego, raz policzonego modelu hałasu.
 *
 * Dwa osobne polecenia, bo PostgreSQL nie pozwala na parametry ($1…) w poleceniach typu CREATE (tylko w SELECT / INSERT):
 * najpierw pusta tabela, potem wypełnienie jej zapytaniem z parametrami.
 */
export const CREATE_ROUTE_EDGES_SQL = `
CREATE TEMP TABLE route_edges (
  id           BIGINT PRIMARY KEY,
  source       BIGINT NOT NULL,
  target       BIGINT NOT NULL,
  length_m     DOUBLE PRECISION NOT NULL,
  cost         DOUBLE PRECISION NOT NULL,  -- koszt bazowy source -> target (−1 = nie wolno)
  reverse_cost DOUBLE PRECISION NOT NULL,  -- koszt bazowy target -> source (−1 = nie wolno)
  db           DOUBLE PRECISION NOT NULL
) ON COMMIT DROP
`;

/**
 * Wypełnia route_edges. Parametry: $1 = ile minut odczyt czujnika jest "świeży", $2 = promień strefy wydarzenia (m),
 * $3..$6 = prostokąt (west, south, east, north), $7 = sposób poruszania się ('walk' / 'bike').
 * Pieszo: tylko odcinki z foot, koszt = długość w obie strony. Rowerem: odcinki z dostępem dla roweru,
 * koszt = długość × wygoda drogi, a w zakazanym kierunku (ulica jednokierunkowa) −1.
 */
export const FILL_ROUTE_EDGES_SQL = `
WITH live AS (
  -- najnowszy odczyt każdego aktywnego czujnika, o ile jest świeży
  SELECT ST_Y(s.location) AS lat, ST_X(s.location) AS lng, m.db_level::float8 AS db
  FROM sensors s
  JOIN LATERAL (
    SELECT db_level, "timestamp" FROM measurements
    WHERE sensor_id = s.id ORDER BY "timestamp" DESC LIMIT 1
  ) m ON true
  WHERE s.status = 'active' AND m."timestamp" > now() - make_interval(mins => $1::int)
),
ev AS (
  -- trwające teraz wydarzenia (środek strefy)
  SELECT ST_Y(ST_Centroid(geometry)) AS lat, ST_X(ST_Centroid(geometry)) AS lng
  FROM city_events
  WHERE start_time <= now() AND end_time >= now()
),
mid AS (
  -- krawędzie z prostokąta i punkt w ich połowie
  SELECT e.id, e.source, e.target, e.length_m,
         CASE WHEN $7::text = 'bike' THEN (CASE WHEN e.bike_forward  THEN e.length_m * e.bike_factor ELSE -1 END)
              ELSE e.length_m END AS cost,
         CASE WHEN $7::text = 'bike' THEN (CASE WHEN e.bike_backward THEN e.length_m * e.bike_factor ELSE -1 END)
              ELSE e.length_m END AS reverse_cost,
         ST_Y(ST_LineInterpolatePoint(e.geom, 0.5)) AS lat,
         ST_X(ST_LineInterpolatePoint(e.geom, 0.5)) AS lng
  FROM road_edges e
  WHERE e.geom && ST_MakeEnvelope($3::float8, $4::float8, $5::float8, $6::float8, 4326)
    AND (CASE WHEN $7::text = 'bike' THEN e.bike_forward OR e.bike_backward ELSE e.foot END)
),
dist AS (
  SELECT m.id, l.db,
         GREATEST(1, ${distanceSql('l.lat', 'l.lng', 'm.lat', 'm.lng')}) AS d  -- min. 1 m: unikamy dzielenia przez 0
  FROM mid m CROSS JOIN live l
),
idw AS (
  SELECT id, min(d) AS nearest, sum(db / power(d, 2)) / sum(1 / power(d, 2)) AS idw_db
  FROM dist GROUP BY id
),
boost AS (
  SELECT m.id,
         max(${EVENT_BOOST_DB} * GREATEST(0, 1 - ${distanceSql('v.lat', 'v.lng', 'm.lat', 'm.lng')} / ($2::float8 * ${EVENT_REACH}))) AS b
  FROM mid m CROSS JOIN ev v
  GROUP BY m.id
)
INSERT INTO route_edges (id, source, target, length_m, cost, reverse_cost, db)
SELECT m.id, m.source, m.target, m.length_m, m.cost, m.reverse_cost,
       ${BACKGROUND_DB}
         + (COALESCE(idw.idw_db, ${BACKGROUND_DB}) - ${BACKGROUND_DB})
           * GREATEST(0, 1 - COALESCE(idw.nearest, ${MAX_INFLUENCE_M}) / ${MAX_INFLUENCE_M}.0)
         + COALESCE(boost.b, 0) AS db
FROM mid m
LEFT JOIN idw   ON idw.id = m.id
LEFT JOIN boost ON boost.id = m.id
`;
