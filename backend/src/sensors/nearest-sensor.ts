import { DbService } from '../db/db.service';

// Czujnik "w pobliżu": domyślnie do 800 m od punktu, z odczytem nie starszym niż 15 min
const RADIUS_M = 800;
const FRESH_MIN = 15;

export interface NearbySensor {
  name: string;
  db: number;
  distanceM: number;
}

/**
 * Najbliższy aktywny czujnik ze świeżym odczytem (albo null). Używają go plan ochrony przed hałasem
 * (poziom hałasu w miejscu zgłoszenia) i przystanki komunikacji (hałas przy przystanku).
 */
export async function nearestSensor(db: DbService, lat: number, lng: number, radiusM = RADIUS_M): Promise<NearbySensor | null> {
  const [row] = await db.query<NearbySensor>(
    `SELECT s.name, m.db_level::float8 AS db,
            ST_Distance(s.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS "distanceM"
     FROM sensors s
     JOIN LATERAL (SELECT db_level, "timestamp" FROM measurements WHERE sensor_id = s.id ORDER BY "timestamp" DESC LIMIT 1) m ON true
     WHERE s.status = 'active'
       AND m."timestamp" > now() - make_interval(mins => $3)
       AND ST_DWithin(s.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $4)
     ORDER BY "distanceM"
     LIMIT 1`,
    [lng, lat, FRESH_MIN, radiusM],
  );
  return row ?? null;
}
