/*
 * Mała, sztuczna sieć dróg do testów integracyjnych w CI (GitHub Actions nie pobiera prawdziwych dróg z Overpass API —
 * byłoby to wolne i zależne od cudzego serwera). Siatka 9 × 9 skrzyżowań wokół Rynku we Wrocławiu, ok. 1,1 × 0,9 km.
 *
 * Uruchomienie:  docker compose exec backend npm run seed:test-roads
 * BEZPIECZNE lokalnie: jeśli w bazie są już drogi (np. z import:osm), skrypt niczego nie zmienia.
 */
import { Pool } from 'pg';
import { ROADS_INDEX_SQL, ROADS_SCHEMA_SQL } from '../scripts/roads-schema';

/** Id wierzchołków siatki: 900 000 000 + wiersz × 100 + kolumna (daleko od prawdziwych id węzłów OSM w tym rejonie). */
const BASE_ID = 900_000_000;

const SEED_SQL = `
INSERT INTO road_vertices (id, geom)
SELECT ${BASE_ID} + r * 100 + c,
       ST_SetSRID(ST_MakePoint(17.0250 + c * 0.0020, 51.1040 + r * 0.0010), 4326)  -- (długość, szerokość)
FROM generate_series(0, 8) AS r, generate_series(0, 8) AS c;

-- Krawędzie: do sąsiada w prawo (ta sama kolumna + 1, o ile nie ostatnia kolumna) i do sąsiada wyżej (wiersz + 1).
-- Ulice osiedlowe: pieszo i rowerem w obie strony.
INSERT INTO road_edges (osm_way_id, source, target, highway, length_m, geom, foot, bike_forward, bike_backward, bike_factor)
SELECT 0, a.id, b.id, 'residential',
       ST_Length(ST_MakeLine(a.geom, b.geom)::geography),
       ST_MakeLine(a.geom, b.geom),
       true, true, true, 1.2
FROM road_vertices a
JOIN road_vertices b ON (b.id = a.id + 1 AND (a.id - ${BASE_ID}) % 100 < 8) OR b.id = a.id + 100
WHERE a.id >= ${BASE_ID} AND b.id >= ${BASE_ID};
`;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query(ROADS_SCHEMA_SQL);
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM road_edges');
    if (Number(rows[0].n) > 0) {
      console.log(`W bazie są już drogi (${rows[0].n} odcinków) — pomijam sztuczną siatkę.`);
      return;
    }
    await client.query('BEGIN');
    await client.query(SEED_SQL);
    await client.query(ROADS_INDEX_SQL);
    await client.query('COMMIT');
    const count = await client.query<{ v: string; e: string }>(
      'SELECT (SELECT count(*) FROM road_vertices) AS v, (SELECT count(*) FROM road_edges) AS e',
    );
    console.log(`Testowa siatka dróg gotowa: ${count.rows[0].v} wierzchołków, ${count.rows[0].e} odcinków.`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error('Nie udało się utworzyć testowej sieci dróg:', e);
  process.exit(1);
});
