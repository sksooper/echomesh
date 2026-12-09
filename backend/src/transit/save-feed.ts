import type { PoolClient } from 'pg';
import type { Feed } from './gtfs';
import { TRANSIT_SCHEMA_SQL } from './transit-schema';

const BATCH = 20_000;

function* chunks<T>(items: T[], size: number): Generator<T[]> {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}

/**
 * Zapisuje rozkład w bazie w jednej transakcji: stare dane znikają dopiero, gdy nowe są gotowe
 * (aplikacja przez cały import widzi poprzedni rozkład). Wstawianie partiami przez unnest().
 */
export async function saveFeed(client: PoolClient, feed: Feed, source: string): Promise<void> {
  await client.query('BEGIN');
  try {
    await client.query(TRANSIT_SCHEMA_SQL);
    await client.query('TRUNCATE transit_stops, transit_departures, transit_segments, transit_feed RESTART IDENTITY');

    for (const b of chunks(feed.stops, BATCH)) {
      await client.query(
        `INSERT INTO transit_stops (id, code, name, location)
         SELECT id, code, name, ST_SetSRID(ST_MakePoint(lng, lat), 4326)
         FROM unnest($1::text[], $2::text[], $3::text[], $4::float8[], $5::float8[]) AS t(id, code, name, lat, lng)`,
        [b.map((s) => s.id), b.map((s) => s.code), b.map((s) => s.name), b.map((s) => s.lat), b.map((s) => s.lng)],
      );
    }

    for (const b of chunks(feed.departures, BATCH)) {
      await client.query(
        `INSERT INTO transit_departures (stop_id, route, mode, headsign, dep_min, days)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::smallint[], $6::smallint[])`,
        [b.map((d) => d.stopId), b.map((d) => d.route), b.map((d) => d.mode), b.map((d) => d.headsign), b.map((d) => d.depMin), b.map((d) => d.days)],
      );
    }

    for (const b of chunks(feed.segments, 2_000)) {
      await client.query(
        `INSERT INTO transit_segments (from_stop, to_stop, geom, tram, bus)
         SELECT from_stop, to_stop, ST_GeomFromText(wkt, 4326), tram::smallint[], bus::smallint[]
         FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) AS t(from_stop, to_stop, wkt, tram, bus)`,
        [
          b.map((s) => s.fromStop),
          b.map((s) => s.toStop),
          b.map((s) => `LINESTRING(${s.coords.map(([lat, lng]) => `${lng} ${lat}`).join(', ')})`),
          b.map((s) => `{${s.tram.join(',')}}`), // literał tablicy PostgreSQL, rzutowany na smallint[]
          b.map((s) => `{${s.bus.join(',')}}`),
        ],
      );
    }

    await client.query('INSERT INTO transit_feed (valid_from, valid_to, source) VALUES ($1, $2, $3)', [feed.validFrom, feed.validTo, source]);
    await client.query('ANALYZE transit_stops, transit_departures, transit_segments');
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  }
}
