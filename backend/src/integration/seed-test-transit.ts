/*
 * Mały, sztuczny rozkład jazdy do testów integracyjnych w CI (bez pobierania prawdziwego GTFS z serwera miasta).
 * Trzy przystanki obok Rynku: tramwaj "0T" co 10 min (T1 -> T2 -> T3) i autobus "TB" co 20 min z powrotem,
 * codziennie przez całą dobę — więc testy zawsze znajdą najbliższe odjazdy, niezależnie od godziny.
 * Dane przechodzą przez ten sam parser (buildFeed) i zapis (saveFeed) co prawdziwy import.
 *
 * Uruchomienie:  docker compose exec backend npm run seed:test-transit
 * BEZPIECZNE lokalnie: jeśli w bazie jest już rozkład (np. z import:gtfs), skrypt niczego nie zmienia.
 */
import { Pool } from 'pg';
import { buildFeed } from '../transit/gtfs';
import { saveFeed } from '../transit/save-feed';
import { TRANSIT_SCHEMA_SQL } from '../transit/transit-schema';

const STOPS = [
  { id: 'test-1', name: 'Test Rynek', lat: 51.11, lng: 17.03 },
  { id: 'test-2', name: 'Test Ratusz', lat: 51.11, lng: 17.033 },
  { id: 'test-3', name: 'Test Plac', lat: 51.11, lng: 17.036 },
];

const time = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`;

function testFeedFiles(): Map<string, string> {
  const trips = ['route_id,service_id,trip_id,trip_headsign,shape_id'];
  const stopTimes = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type'];
  const run = (route: string, trip: string, start: number, headsign: string, stops: string[], shape: string) => {
    trips.push(`${route},all,${trip},"${headsign}",${shape}`);
    stops.forEach((stop, i) => stopTimes.push(`${trip},${time(start + 2 * i)},${time(start + 2 * i)},${stop},${i},0`));
  };
  for (let m = 0; m < 24 * 60; m += 10) run('0T', `tram-${m}`, m, 'Test Plac', ['test-1', 'test-2', 'test-3'], 'east');
  for (let m = 5; m < 24 * 60; m += 20) run('TB', `bus-${m}`, m, 'Test Rynek', ['test-3', 'test-2', 'test-1'], 'west');

  // kształt trasy: 7 punktów po linii prostej między skrajnymi przystankami
  const line = (from: number, to: number) => Array.from({ length: 7 }, (_, i) => from + ((to - from) * i) / 6);
  const shape = (id: string, lngs: number[]) => lngs.map((lng, i) => `${id},51.11,${lng.toFixed(5)},${i}`);

  return new Map([
    ['stops.txt', ['stop_id,stop_code,stop_name,stop_lat,stop_lon', ...STOPS.map((s) => `${s.id},${s.id},"${s.name}",${s.lat},${s.lng}`)].join('\n')],
    ['routes.txt', 'route_id,route_short_name,route_type\n0T,0T,0\nTB,TB,3'],
    ['calendar.txt', 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nall,1,1,1,1,1,1,1,20260101,20991231'],
    ['trips.txt', trips.join('\n')],
    ['stop_times.txt', stopTimes.join('\n')],
    ['shapes.txt', ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', ...shape('east', line(17.03, 17.036)), ...shape('west', line(17.036, 17.03))].join('\n')],
  ]);
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query(TRANSIT_SCHEMA_SQL);
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM transit_stops');
    if (Number(rows[0].n) > 0) {
      console.log(`W bazie jest już rozkład (${rows[0].n} przystanków) — pomijam testowy rozkład.`);
      return;
    }
    const feed = buildFeed(testFeedFiles());
    await saveFeed(client, feed, 'seed:test-transit');
    console.log(`Testowy rozkład gotowy: ${feed.stops.length} przystanki, ${feed.departures.length} odjazdów, ${feed.segments.length} odcinki.`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error('Nie udało się utworzyć testowego rozkładu:', e);
  process.exit(1);
});
