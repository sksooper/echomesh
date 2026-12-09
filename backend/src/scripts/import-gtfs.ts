/*
 * Import rozkładu jazdy komunikacji miejskiej Wrocławia (GTFS) do PostgreSQL.
 *   docker compose exec backend npm run import:gtfs              # aktualny rozkład z API otwartych danych Wrocławia
 *   docker compose exec backend npm run import:gtfs -- --force    # importuj nawet wtedy, gdy ten rozkład już jest w bazie
 *   docker compose exec backend npm run import:gtfs -- /tmp/gtfs.zip   # plik ZIP skopiowany do kontenera
 * Skąd rozkład: API (transit/catalogue.ts) zwraca identyfikatory archiwów; pobieramy najnowsze po kolei i bierzemy
 * to, które obowiązuje dzisiaj (daty z feed_info.txt / calendar.txt). Jeśli w bazie jest już właśnie ten plik,
 * import kończy się od razu — dzięki temu można go uruchamiać codziennie (np. z crona na serwerze).
 * Import jest idempotentny: poprzedni rozkład jest zastępowany nowym w jednej transakcji.
 */
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { CATALOGUE_URL, catalogueFileIds, FeedCandidate, fileUrl, inForce, pickFeed } from '../transit/catalogue';
import { buildFeed, feedValidity, GTFS_FILES } from '../transit/gtfs';
import { saveFeed } from '../transit/save-feed';
import { TRANSIT_SCHEMA_SQL } from '../transit/transit-schema';
import { readZip } from '../transit/zip';

const TIMEOUT_MS = 120_000;
// ile najnowszych archiwów sprawdzamy (zwykle obowiązujące jest pierwszym albo drugim)
const MAX_CANDIDATES = 4;

const args = process.argv.slice(2);
const force = args.includes('--force');
const localFile = args.find((a) => !a.startsWith('--'));
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date()); // YYYY-MM-DD

const unzipText = (zip: Buffer, names: string[]) =>
  new Map([...readZip(zip, names)].map(([name, data]) => [name, data.toString('utf8')]));

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  const zip = Buffer.from(await res.arrayBuffer());
  if (zip.subarray(0, 2).toString() !== 'PK') throw new Error(`To nie jest archiwum ZIP (${url})`);
  return zip;
}

type Imported = { source: string; validFrom: string | null; validTo: string | null } | null;

/** Wybiera i pobiera archiwum z API. null = w bazie jest już obowiązujący rozkład z tego samego pliku. */
async function fromCatalogue(imported: Imported): Promise<{ zip: Buffer; source: string } | null> {
  console.log(`Katalog: ${CATALOGUE_URL}`);
  const res = await fetch(CATALOGUE_URL, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`API zwróciło HTTP ${res.status}`);
  const ids = catalogueFileIds(await res.json()).slice(0, MAX_CANDIDATES);
  if (ids.length === 0) throw new Error('API nie zwróciło żadnych plików rozkładu.');

  const zips = new Map<number, Buffer>();
  const candidates: FeedCandidate[] = [];
  for (const id of ids) {
    const url = fileUrl(id);
    if (!force && imported?.source === url && inForce(imported, today)) {
      console.log(`Rozkład z pliku ${id} (${imported.validFrom} – ${imported.validTo}) jest już w bazie i obowiązuje — nic do zrobienia.`);
      return null;
    }
    const zip = await download(url);
    const validity = feedValidity(unzipText(zip, ['feed_info.txt', 'calendar.txt']));
    console.log(`  plik ${id}: ${validity.validFrom ?? '?'} – ${validity.validTo ?? '?'} (${(zip.length / 1e6).toFixed(1)} MB)`);
    zips.set(id, zip);
    candidates.push({ id, ...validity });
    if (inForce(validity, today)) break; // od najnowszych: pierwszy obowiązujący to ten właściwy
  }

  const chosen = pickFeed(candidates, today);
  if (!chosen) throw new Error('Żadne z archiwów nie ma dat ważności.');
  const source = fileUrl(chosen.id);
  if (!force && imported?.source === source) {
    console.log(`Najlepszy dostępny rozkład (plik ${chosen.id}) jest już w bazie — nic do zrobienia.`);
    return null;
  }
  console.log(`Wybrano plik ${chosen.id}${inForce(chosen, today) ? ' (obowiązuje dzisiaj)' : ' (żaden plik nie obowiązuje dzisiaj — biorę najlepszy dostępny)'}`);
  return { zip: zips.get(chosen.id)!, source };
}

async function main() {
  const started = Date.now();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await pool.query(TRANSIT_SCHEMA_SQL);
    const { rows } = await pool.query<{ source: string; validFrom: string | null; validTo: string | null }>(
      `SELECT source, to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_to, 'YYYY-MM-DD') AS "validTo" FROM transit_feed`,
    );

    let input: { zip: Buffer; source: string } | null;
    if (localFile) {
      console.log(`Plik: ${localFile}`);
      input = { zip: readFileSync(localFile), source: localFile };
    } else {
      input = await fromCatalogue(rows[0] ?? null);
    }
    if (!input) return;

    const feed = buildFeed(unzipText(input.zip, GTFS_FILES));
    const trams = feed.segments.filter((s) => s.tram.some((n) => n > 0)).length;
    console.log(
      `Rozkład ${feed.validFrom ?? '?'} – ${feed.validTo ?? '?'}: ${feed.stops.length} przystanków, ` +
        `${feed.departures.length} odjazdów, ${feed.segments.length} odcinków (z tramwajami: ${trams})`,
    );
    if (feed.stops.length === 0 || feed.departures.length === 0) throw new Error('Rozkład nie zawiera przystanków lub odjazdów.');
    if (feed.validTo && feed.validTo < today) {
      console.warn(`Uwaga: rozkład był ważny do ${feed.validTo}. Aplikacja użyje go jako "typowego tygodnia".`);
    }

    const client = await pool.connect();
    try {
      await saveFeed(client, feed, input.source);
    } finally {
      client.release();
    }
    console.log(`Import zakończony (${((Date.now() - started) / 1000).toFixed(0)} s).`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error('Import GTFS nie powiódł się:', e instanceof Error ? e.message : e);
  process.exit(1);
});
