/*
 * Przetwarzanie rozkładu jazdy w formacie GTFS (pliki CSV z archiwum ZIP) na dane, których potrzebuje EchoMesh:
 * - przystanki (punkty na mapie),
 * - odjazdy z przystanków (linia, kierunek, godzina, dni tygodnia),
 * - odcinki między kolejnymi przystankami z liczbą kursów tramwajów i autobusów w każdej godzinie
 *   (z tego frontend liczy hałas komunikacji miejskiej).
 * Wszystko tutaj to czyste funkcje (bez bazy), więc łatwo je testować.
 */

export type Mode = 'tram' | 'bus';

export interface TransitStop {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
}

export interface Departure {
  stopId: string;
  route: string;
  mode: Mode;
  headsign: string;
  /** Minuty od północy dnia kursu; po północy GTFS pozwala na > 24 h (np. 25:10 = 1510). */
  depMin: number;
  /** Dni tygodnia jako maska bitowa: bit 0 = poniedziałek … bit 6 = niedziela. */
  days: number;
}

/** Typy dni w statystyce kursów: 0 = dzień roboczy (środa), 1 = sobota, 2 = niedziela. */
export const DAY_TYPES = 3;
const DAY_TYPE_BIT = [1 << 2, 1 << 5, 1 << 6];
/** Długość tablic z liczbą kursów: 3 typy dni × 24 godziny (indeks = typ dnia × 24 + godzina). */
export const SLOTS = DAY_TYPES * 24;

export interface Segment {
  fromStop: string;
  toStop: string;
  /** Przebieg odcinka [szerokość, długość] — wycięty z kształtu trasy (shapes.txt) i uproszczony. */
  coords: [number, number][];
  tram: number[];
  bus: number[];
}

export interface Feed {
  stops: TransitStop[];
  departures: Departure[];
  segments: Segment[];
  /** Okres ważności rozkładu (YYYY-MM-DD) z feed_info.txt albo calendar.txt. */
  validFrom: string | null;
  validTo: string | null;
}

// ---------- CSV ----------

/** Dzieli jedną linię CSV na pola (obsługuje cudzysłowy i "" wewnątrz pola). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

/**
 * Wywołuje `row(get)` dla każdego wiersza pliku CSV; `get('kolumna')` zwraca wartość pola ('' gdy brak kolumny).
 * Bez tworzenia obiektu dla każdego wiersza — stop_times.txt ma ponad milion wierszy.
 */
export function forEachRow(text: string, row: (get: (column: string) => string) => void): void {
  // linie wycinamy po kolei (indexOf), zamiast dzielić cały plik na tablicę — mniej pamięci przy dużych plikach
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0; // znak BOM na początku pliku
  const nextLine = (): string | null => {
    if (pos >= text.length) return null;
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    const line = text.slice(pos, end > pos && text[end - 1] === '\r' ? end - 1 : end);
    pos = end + 1;
    return line;
  };
  const header = splitCsvLine(nextLine() ?? '').map((h) => h.trim());
  const index = new Map(header.map((h, i) => [h, i]));
  let fields: string[] = [];
  const get = (column: string) => {
    const i = index.get(column);
    return i === undefined ? '' : (fields[i] ?? '').trim();
  };
  for (let line = nextLine(); line !== null; line = nextLine()) {
    if (!line) continue;
    fields = splitCsvLine(line);
    row(get);
  }
}

// ---------- czas i kalendarz ----------

/** "25:10:00" -> 1510 (minuty od północy dnia kursu); niepoprawny zapis -> null. */
export function parseGtfsTime(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** "20261026" -> "2026-10-26" */
const isoDate = (d: string) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null);

// ---------- geometria ----------

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Przybliżona odległość w metrach (rzut równoodległościowy — na kilku kilometrach błąd jest pomijalny). */
export function distanceM(a: [number, number], b: [number, number]): number {
  const x = toRad(b[1] - a[1]) * Math.cos(toRad((a[0] + b[0]) / 2));
  const y = toRad(b[0] - a[0]);
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

/**
 * Dla kolejnych przystanków kursu znajduje najbliższe punkty kształtu trasy, idąc tylko do przodu
 * (trasa może wracać tą samą ulicą — wtedy nie wolno "przeskoczyć" na powrót).
 */
export function locateStops(shape: [number, number][], stops: [number, number][]): number[] {
  const result: number[] = [];
  let from = 0;
  for (const stop of stops) {
    let best = from;
    let bestD = Infinity;
    for (let i = from; i < shape.length; i++) {
      const d = distanceM(shape[i], stop);
      if (d < bestD) {
        best = i;
        bestD = d;
      } else if (bestD < 60 && d > bestD + 150) break; // znaleźliśmy punkt przy przystanku i odjechaliśmy dalej
    }
    result.push(best);
    from = best;
  }
  return result;
}

/** Upraszcza linię algorytmem Douglasa-Peuckera (tolerancja w metrach) — mniej punktów do przesłania na mapę. */
export function simplify(points: [number, number][], toleranceM: number): [number, number][] {
  if (points.length <= 2) return points;
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = pointToSegmentM(points[i], points[a], points[b]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > toleranceM) {
      keep[idx] = true;
      stack.push([a, idx], [idx, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function pointToSegmentM(p: [number, number], a: [number, number], b: [number, number]): number {
  // współrzędne lokalne w metrach względem a
  const k = Math.cos(toRad(a[0]));
  const ax = 0;
  const ay = 0;
  const bx = toRad(b[1] - a[1]) * k * 6_371_000;
  const by = toRad(b[0] - a[0]) * 6_371_000;
  const px = toRad(p[1] - a[1]) * k * 6_371_000;
  const py = toRad(p[0] - a[0]) * 6_371_000;
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / len2));
  return Math.hypot(px - t * bx, py - t * by);
}

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

// ---------- cały rozkład ----------

/**
 * Okres ważności rozkładu (YYYY-MM-DD): z feed_info.txt, a gdy go brak — od najwcześniejszego początku do
 * najpóźniejszego końca usług w calendar.txt. Wystarczą te dwa małe pliki — import używa tego, żeby wybrać
 * archiwum obowiązujące dzisiaj, zanim przetworzy cały rozkład.
 */
export function feedValidity(files: Map<string, string>): { validFrom: string | null; validTo: string | null } {
  let validFrom: string | null = null;
  let validTo: string | null = null;
  if (files.has('calendar.txt')) {
    forEachRow(files.get('calendar.txt')!, (get) => {
      const from = isoDate(get('start_date'));
      const to = isoDate(get('end_date'));
      if (from && (!validFrom || from < validFrom)) validFrom = from;
      if (to && (!validTo || to > validTo)) validTo = to;
    });
  }
  if (files.has('feed_info.txt')) {
    forEachRow(files.get('feed_info.txt')!, (get) => {
      validFrom = isoDate(get('feed_start_date')) ?? validFrom;
      validTo = isoDate(get('feed_end_date')) ?? validTo;
    });
  }
  return { validFrom, validTo };
}

/** Pliki GTFS potrzebne do importu (shapes.txt i feed_info.txt są opcjonalne). */
export const GTFS_FILES = ['stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt', 'calendar.txt', 'shapes.txt', 'feed_info.txt'];

export function buildFeed(files: Map<string, string>): Feed {
  for (const required of ['stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt', 'calendar.txt']) {
    if (!files.has(required)) throw new Error(`Brak pliku ${required} w archiwum GTFS`);
  }

  // przystanki
  const stops: TransitStop[] = [];
  const stopIndex = new Map<string, number>();
  forEachRow(files.get('stops.txt')!, (get) => {
    const lat = Number(get('stop_lat'));
    const lng = Number(get('stop_lon'));
    if (!get('stop_id') || !Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0) return;
    stopIndex.set(get('stop_id'), stops.length);
    stops.push({ id: get('stop_id'), code: get('stop_code'), name: get('stop_name'), lat, lng });
  });

  // linie: numer i rodzaj pojazdu (route_type 0 = tramwaj; resztę traktujemy jak autobus)
  const routes = new Map<string, { name: string; mode: Mode }>();
  forEachRow(files.get('routes.txt')!, (get) => {
    routes.set(get('route_id'), { name: get('route_short_name') || get('route_id'), mode: get('route_type') === '0' ? 'tram' : 'bus' });
  });

  // kalendarz: w jakie dni tygodnia jeździ dana usługa (wyjątki z calendar_dates pomijamy — liczymy "typowy tydzień")
  const services = new Map<string, number>();
  forEachRow(files.get('calendar.txt')!, (get) => {
    let mask = 0;
    WEEKDAYS.forEach((d, i) => {
      if (get(d) === '1') mask |= 1 << i;
    });
    services.set(get('service_id'), mask);
  });
  const { validFrom, validTo } = feedValidity(files);

  // kursy
  const trips = new Map<string, { route: string; mode: Mode; headsign: string; days: number; shape: string }>();
  forEachRow(files.get('trips.txt')!, (get) => {
    const route = routes.get(get('route_id'));
    const days = services.get(get('service_id'));
    if (!route || !days) return;
    trips.set(get('trip_id'), { route: route.name, mode: route.mode, headsign: get('trip_headsign'), days, shape: get('shape_id') });
  });

  // kształty tras (opcjonalne): shape_id -> punkty w kolejności
  const shapes = new Map<string, { seq: number; p: [number, number] }[]>();
  if (files.has('shapes.txt')) {
    forEachRow(files.get('shapes.txt')!, (get) => {
      const id = get('shape_id');
      if (!shapes.has(id)) shapes.set(id, []);
      shapes.get(id)!.push({ seq: Number(get('shape_pt_sequence')), p: [Number(get('shape_pt_lat')), Number(get('shape_pt_lon'))] });
    });
  }
  const shapePoints = new Map<string, [number, number][]>();
  for (const [id, pts] of shapes) shapePoints.set(id, pts.sort((a, b) => a.seq - b.seq).map((x) => x.p));
  shapes.clear();

  // postoje kursów: trip_id -> płaska tablica [kolejność, indeks przystanku, odjazd (min), bez wsiadania (0/1)]
  const stopTimes = new Map<string, number[]>();
  const stopTimesText = files.get('stop_times.txt')!;
  files.delete('stop_times.txt'); // największy plik — zwalniamy go zaraz po przetworzeniu
  forEachRow(stopTimesText, (get) => {
    const trip = get('trip_id');
    const stop = stopIndex.get(get('stop_id'));
    const dep = parseGtfsTime(get('departure_time') || get('arrival_time'));
    if (!trips.has(trip) || stop === undefined || dep === null) return;
    if (!stopTimes.has(trip)) stopTimes.set(trip, []);
    stopTimes.get(trip)!.push(Number(get('stop_sequence')), stop, dep, get('pickup_type') === '1' ? 1 : 0);
  });

  const departures = new Map<string, Departure>();
  const segments = new Map<string, Segment>();
  const located = new Map<string, number[]>(); // kształt + przystanki -> indeksy punktów kształtu (cache)

  for (const [tripId, flat] of stopTimes) {
    const trip = trips.get(tripId)!;
    const rows: { seq: number; stop: number; dep: number; noPickup: boolean }[] = [];
    for (let i = 0; i < flat.length; i += 4) rows.push({ seq: flat[i], stop: flat[i + 1], dep: flat[i + 2], noPickup: flat[i + 3] === 1 });
    rows.sort((a, b) => a.seq - b.seq);

    // odjazdy: każdy postój z możliwością wsiadania, poza ostatnim przystankiem kursu
    rows.forEach((r, i) => {
      if (r.noPickup || i === rows.length - 1) return;
      const stopId = stops[r.stop].id;
      const key = `${stopId}|${trip.route}|${trip.headsign}|${r.dep}`;
      const existing = departures.get(key);
      if (existing) existing.days |= trip.days;
      else departures.set(key, { stopId, route: trip.route, mode: trip.mode, headsign: trip.headsign, depMin: r.dep, days: trip.days });
    });

    // odcinki między kolejnymi przystankami + liczba przejazdów w godzinie odjazdu z pierwszego przystanku
    const shape = shapePoints.get(trip.shape);
    let idx: number[] | null = null;
    if (shape && shape.length > 1) {
      const key = `${trip.shape}|${rows.map((r) => r.stop).join(',')}`;
      idx = located.get(key) ?? null;
      if (!idx) {
        idx = locateStops(shape, rows.map((r) => [stops[r.stop].lat, stops[r.stop].lng]));
        located.set(key, idx);
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i];
      const b = rows[i + 1];
      if (a.stop === b.stop) continue;
      const key = `${a.stop}>${b.stop}`;
      let seg = segments.get(key);
      if (!seg) {
        const sa: [number, number] = [stops[a.stop].lat, stops[a.stop].lng];
        const sb: [number, number] = [stops[b.stop].lat, stops[b.stop].lng];
        const middle = shape && idx && idx[i + 1] > idx[i] ? shape.slice(idx[i], idx[i + 1] + 1) : [];
        const line = simplify([sa, ...middle, sb], 4).map(([lat, lng]) => [round5(lat), round5(lng)] as [number, number]);
        seg = { fromStop: stops[a.stop].id, toStop: stops[b.stop].id, coords: line, tram: new Array(SLOTS).fill(0), bus: new Array(SLOTS).fill(0) };
        segments.set(key, seg);
      }
      const hour = Math.floor(a.dep / 60) % 24; // kursy po północy (25:10) liczymy w godzinie 1:00 tego samego typu dnia
      const counts = trip.mode === 'tram' ? seg.tram : seg.bus;
      for (let d = 0; d < DAY_TYPES; d++) if (trip.days & DAY_TYPE_BIT[d]) counts[d * 24 + hour]++;
    }
  }

  return { stops, departures: [...departures.values()], segments: [...segments.values()], validFrom, validTo };
}
