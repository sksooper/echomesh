/*
 * Klient Overpass API (OpenStreetMap): pobiera z zadanego obszaru drogi i ścieżki dla pieszych oraz drogi rowerowe.
 * Kto może z nich korzystać (pieszo / rowerem, w którą stronę) rozstrzyga potem classifyWay() w bike.ts.
 * Overpass to publiczny, darmowy serwis: duży obszar (całe miasto) pobieramy kilkoma mniejszymi zapytaniami
 * (kafelkami) jedno po drugim, a przy przeciążeniu serwera ponawiamy próbę z przerwą.
 */

import { WALKABLE_HIGHWAYS } from './bike';
import { TileCache, tileKey } from './tile-cache';

export interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** Fragment drogi z OSM z geometrią: nodes = id węzłów, geometry = ich współrzędne (w tej samej kolejności). */
export interface OverpassWay {
  type: 'way';
  id: number;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

/** Domyślny obszar: cały Wrocław (prostokąt wokół granic miasta). */
export const DEFAULT_BBOX = '51.04,16.80,51.21,17.18';

/** Parsuje "południe,zachód,północ,wschód" (np. z OSM_BBOX) i sprawdza poprawność. */
export function parseBBox(text: string): BBox {
  const parts = text.split(',').map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`OSM_BBOX musi mieć postać "południe,zachód,północ,wschód", a jest: "${text}"`);
  }
  const [south, west, north, east] = parts;
  if (south >= north || west >= east || south < -90 || north > 90 || west < -180 || east > 180) {
    throw new Error(`OSM_BBOX ma niepoprawny zakres: "${text}"`);
  }
  return { south, west, north, east };
}

/**
 * Drobne drogi, których nie importujemy: dojazdy wewnątrz osiedli, do garaży i magazynów (service) oraz drogi
 * polne i leśne (track). Dla tras po mieście prawie nic nie wnoszą, a jest ich bardzo dużo — zwłaszcza na
 * obrzeżach — więc import całego miasta zajmowałby wielokrotnie więcej pamięci i czasu.
 */
export const SKIPPED_HIGHWAYS = ['service', 'track'];
export const IMPORTED_HIGHWAYS = WALKABLE_HIGHWAYS.filter((h) => !SKIPPED_HIGHWAYS.includes(h));
const WALKABLE = IMPORTED_HIGHWAYS.join('|');

/**
 * Zapytanie Overpass QL:
 *  - drogi z listy IMPORTED_HIGHWAYS, bez zakazu wstępu pieszym (foot=no) i bez dróg prywatnych,
 *  - bez osobno narysowanych chodników i przejść (footway=sidewalk / crossing): pieszy i tak idzie wzdłuż ulicy,
 *    a takich odcinków jest w mieście tyle co samych ulic,
 *  - wszystkie drogi rowerowe (piesi mogą z nich korzystać tylko z wyraźnym pozwoleniem — sprawdza classifyWay),
 *  - "out geom" zwraca dla każdej drogi listę węzłów i ich współrzędne.
 */
export function buildQuery(bbox: BBox, timeoutSeconds = 180): string {
  const area = `(${bbox.south},${bbox.west},${bbox.north},${bbox.east})`;
  return [
    `[out:json][timeout:${timeoutSeconds}];`,
    '(',
    `  way["highway"~"^(${WALKABLE})$"]["foot"!~"^(no|private)$"]["access"!~"^(private|no)$"]["footway"!~"^(sidewalk|crossing)$"]${area};`,
    `  way["highway"="cycleway"]["access"!~"^(private|no)$"]${area};`,
    ');',
    'out geom;',
  ].join('\n');
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Największy bok kafelka (w stopniach, ok. 7–11 km) — mniejsze odpowiedzi Overpass, mniejsze zużycie pamięci. */
const MAX_TILE_DEG = 0.1;

/** Dzieli prostokąt na siatkę kafelków o bokach nie większych niż maxDeg (pokrywają go dokładnie, bez dziur). */
export function splitBBox(bbox: BBox, maxDeg = MAX_TILE_DEG): BBox[] {
  const rows = Math.max(1, Math.ceil((bbox.north - bbox.south) / maxDeg - 1e-9));
  const cols = Math.max(1, Math.ceil((bbox.east - bbox.west) / maxDeg - 1e-9));
  const lat = (i: number) => bbox.south + ((bbox.north - bbox.south) * i) / rows;
  const lng = (j: number) => bbox.west + ((bbox.east - bbox.west) * j) / cols;
  const tiles: BBox[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) tiles.push({ south: lat(i), west: lng(j), north: lat(i + 1), east: lng(j + 1) });
  }
  return tiles;
}

/**
 * Pobiera drogi z całego obszaru kafelek po kafelku. Droga na granicy kafelków przychodzi w obu
 * (zawsze z pełną geometrią), więc łączymy wyniki po identyfikatorze OSM.
 * Z pamięcią podręczną (cache) gotowe kafelki są czytane z dysku, a z sieci pobierane tylko brakujące.
 */
export async function fetchWays(
  bbox: BBox,
  endpoints: string[],
  log: (msg: string) => void = console.log,
  cache?: TileCache,
): Promise<OverpassWay[]> {
  const tiles = splitBBox(bbox);
  const ways = new Map<number, OverpassWay>();
  let fetched = false;
  for (const [i, tile] of tiles.entries()) {
    const label = `Kafelek ${i + 1}/${tiles.length}`;
    const key = tileKey(buildQuery(tile));
    let tileWays = cache ? await cache.read(key) : null;
    if (tileWays) {
      log(`${label}: z pamięci podręcznej (${tileWays.length} dróg)`);
    } else {
      if (fetched) await sleep(2_000); // uprzejma przerwa dla publicznego serwera (tylko między zapytaniami sieciowymi)
      log(`${label}…`);
      tileWays = await fetchTile(tile, endpoints, log);
      fetched = true;
      await cache?.write(key, tileWays); // zapis od razu: po przerwaniu importu ten kafelek nie będzie pobierany ponownie
    }
    for (const way of tileWays) ways.set(way.id, way);
  }
  return [...ways.values()];
}

/**
 * Przeciążony serwer Overpass czasem odpowiada kodem 200, ale zamiast JSON-a przysyła dokument XML/HTML z opisem
 * błędu (np. "runtime error: Query timed out" albo limit zapytań). Wyciągamy z niego czytelny komunikat.
 */
export function overpassErrorText(body: string): string {
  const remark = /<remark>\s*([\s\S]*?)\s*<\/remark>/i.exec(body)?.[1] ?? /<p[^>]*>\s*<strong[^>]*>[^<]*<\/strong>\s*:?\s*([^<]+)/i.exec(body)?.[1];
  const text = (remark ?? body.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return text.length > 160 ? `${text.slice(0, 160)}…` : text || 'pusta odpowiedź';
}

/** Jeden kafelek: kolejne serwery Overpass (na zmianę), do 4 prób, z rosnącą przerwą przy przeciążeniu. */
async function fetchTile(bbox: BBox, endpoints: string[], log: (msg: string) => void): Promise<OverpassWay[]> {
  const query = buildQuery(bbox);
  const attempts = 4;
  let lastError = 'brak odpowiedzi';

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const endpoint = endpoints[(attempt - 1) % endpoints.length];
    try {
      log(`Overpass (${endpoint}), próba ${attempt}/${attempts}…`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'EchoMesh-student-project/1.0' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        if ([429, 502, 503, 504].includes(res.status)) {
          await sleep(5_000 * attempt);
          continue;
        }
        throw new Error(`Overpass zwrócił ${lastError}`);
      }
      const body = await res.text();
      let data: { elements?: OverpassWay[] };
      try {
        data = JSON.parse(body);
      } catch {
        // serwer jest zajęty i odpowiedział opisem błędu — spróbujemy innego / za chwilę
        throw new Error(`serwer zwrócił komunikat zamiast danych: ${overpassErrorText(body)}`);
      }
      // zostawiamy tylko poprawne drogi: węzły i geometria muszą się zgadzać
      return (data.elements ?? []).filter(
        (e) => e.type === 'way' && Array.isArray(e.nodes) && Array.isArray(e.geometry) && e.nodes.length === e.geometry.length && e.nodes.length >= 2,
      );
    } catch (e) {
      lastError = (e as Error).message;
      log(`Próba ${attempt} nieudana: ${lastError}`);
      if (attempt < attempts) await sleep(5_000 * attempt);
    }
  }
  throw new Error(`Nie udało się pobrać danych z Overpass (${lastError}). Spróbuj ponownie za kilka minut.`);
}
