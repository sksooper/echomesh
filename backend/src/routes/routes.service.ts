import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { EVENT_RADIUS_M } from '../city-events/city-events.service';
import { DbService, QueryFn } from '../db/db.service';
import { FILL_ROUTE_EDGES_SQL, CREATE_ROUTE_EDGES_SQL } from './noise-sql';
import { chooseQuietRoute, edgeCostSql, SENSITIVITY, SensitivityLevel } from './quiet';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface WalkRoute {
  /** Punkty trasy jako pary [szerokość, długość] — od startu do celu. */
  coordinates: [number, number][];
  distanceM: number;
  durationMin: number;
}

/** Jeden wariant trasy (cichy albo najkrótszy) z jej parametrami hałasu. */
export interface RouteLeg {
  coordinates: [number, number][];
  distanceM: number;
  durationMin: number;
  /** Średni poziom hałasu na trasie (ważony długością odcinków) i najgłośniejszy odcinek; null dla trasy o zerowej długości. */
  avgDb: number | null;
  maxDb: number | null;
}

/** Wynik zapytania o cichą trasę: wariant cichy i najkrótszy do porównania. */
export interface QuietRoute {
  mode: 'walk';
  sensitivity: SensitivityLevel;
  /** Wrażliwość użyta ostatecznie (0 = limit objazdu nie pozwolił na żadną cichszą trasę, pokazujemy najkrótszą). */
  sensitivityUsed: number;
  maxDetour: number | null;
  /** Czy limit objazdu zmusił do zmniejszenia wrażliwości. */
  detourLimited: boolean;
  quiet: RouteLeg;
  direct: RouteLeg;
}

/** Trasa po grafie bez punktów dokładanych przez użytkownika. */
interface PathResult {
  coordinates: [number, number][];
  pathM: number;
  avgDb: number | null;
  maxDb: number | null;
}

const WALK_SPEED_M_PER_MIN = 5_000 / 60; // 5 km/h
const STALE_MINUTES = Number(process.env.STALE_MINUTES ?? 60); // jak długo odczyt czujnika jest "świeży"
const MAX_SNAP_M = 500; // dalej niż 500 m od najbliższej drogi punkt uznajemy za "poza siecią dróg"

interface Snapped {
  id: number;
  dist: number; // odległość punktu od wierzchołka grafu (m)
}

/** Odległość w metrach między dwoma punktami (wzór haversine) — do trasy "z miejsca do tego samego miejsca". */
function haversineM(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

@Injectable()
export class RoutesService {
  constructor(private db: DbService) {}

  /** Najkrótsza trasa piesza po sieci dróg OSM (algorytm Dijkstry z pgRouting). */
  async walk(from: LatLng, to: LatLng): Promise<WalkRoute> {
    try {
      const start = await this.snap(from);
      const end = await this.snap(to);

      // Ten sam wierzchołek: nie ma czego liczyć
      if (start.id === end.id) {
        const distanceM = haversineM(from, to);
        return { coordinates: [[from.lat, from.lng], [to.lat, to.lng]], distanceM: Math.round(distanceM), durationMin: this.minutes(distanceM) };
      }

      // pgr_dijkstra(zapytanie_o_krawędzie, start, cel, czy_skierowany). Graf jest nieskierowany (piesi idą w obie strony),
      // więc koszt "tam" i "z powrotem" to ta sama długość odcinka.
      const rows = await this.db.query<{ lat: number; lng: number; aggCost: number }>(
        `SELECT ST_Y(v.geom) AS lat, ST_X(v.geom) AS lng, d.agg_cost AS "aggCost"
         FROM pgr_dijkstra($1::text, $2::bigint, $3::bigint, false) d
         JOIN road_vertices v ON v.id = d.node
         ORDER BY d.path_seq`,
        [this.edgesSql(from, to), start.id, end.id],
      );
      if (rows.length === 0) throw new NotFoundException('No walking route found between these points');

      // Krawędzie to proste odcinki między węzłami OSM, więc łamana przez wierzchołki trasy jest dokładnym przebiegiem.
      // Doklejamy punkty wskazane przez użytkownika (mogą leżeć kilkadziesiąt metrów od drogi).
      const pathM = rows[rows.length - 1].aggCost;
      const distanceM = pathM + start.dist + end.dist;
      return {
        coordinates: [[from.lat, from.lng], ...rows.map((r): [number, number] => [r.lat, r.lng]), [to.lat, to.lng]],
        distanceM: Math.round(distanceM),
        durationMin: this.minutes(distanceM),
      };
    } catch (e) {
      // 42P01 = undefined_table: import dróg jeszcze nie został wykonany
      if ((e as { code?: string }).code === '42P01') throw this.notImported();
      throw e;
    }
  }

  /**
   * Cicha trasa piesza: liczy model hałasu dla krawędzi w okolicy, a potem Dijkstrę z kosztem
   * długość × (1 + wrażliwość × ((dB − 50)/10)²). Zwraca też najkrótszą trasę do porównania.
   * Gdy cicha trasa jest dłuższa niż pozwala limit objazdu, wrażliwość jest zmniejszana o połowę (do 5 razy);
   * jeśli to nie pomaga — zostaje najkrótsza trasa.
   */
  async quiet(from: LatLng, to: LatLng, sensitivity: SensitivityLevel, maxDetour: number | null): Promise<QuietRoute> {
    try {
      const start = await this.snap(from);
      const end = await this.snap(to);

      // Ten sam wierzchołek: trasa zerowej długości, obie wersje identyczne
      if (start.id === end.id) {
        const distanceM = haversineM(from, to);
        const leg: RouteLeg = {
          coordinates: [[from.lat, from.lng], [to.lat, to.lng]],
          distanceM: Math.round(distanceM),
          durationMin: this.minutes(distanceM),
          avgDb: null,
          maxDb: null,
        };
        return { mode: 'walk', sensitivity, sensitivityUsed: SENSITIVITY[sensitivity], maxDetour, detourLimited: false, quiet: leg, direct: leg };
      }

      const box = this.bbox(from, to);
      // Transakcja, bo tabela tymczasowa route_edges istnieje tylko w jednym połączeniu z bazą
      return await this.db.transaction(async (query) => {
        await query(CREATE_ROUTE_EDGES_SQL);
        await query(FILL_ROUTE_EDGES_SQL, [STALE_MINUTES, EVENT_RADIUS_M, box.west, box.south, box.east, box.north]);

        const direct = await this.path(query, start.id, end.id, edgeCostSql(0));
        const choice = await chooseQuietRoute(SENSITIVITY[sensitivity], direct.pathM, maxDetour, (s) =>
          this.path(query, start.id, end.id, edgeCostSql(s)),
        );
        const quiet = choice.route ?? direct;

        return {
          mode: 'walk' as const,
          sensitivity,
          sensitivityUsed: choice.sensitivity,
          maxDetour,
          detourLimited: choice.limited,
          quiet: this.toLeg(quiet, from, to, start, end),
          direct: this.toLeg(direct, from, to, start, end),
        };
      });
    } catch (e) {
      if ((e as { code?: string }).code === '42P01') throw this.notImported();
      throw e;
    }
  }

  /** Dijkstra z podanym kosztem (fragment SQL) po tabeli route_edges; liczy też długość i hałas na trasie. */
  private async path(query: QueryFn, startId: number, endId: number, costSql: string): Promise<PathResult> {
    const edgesSql = `SELECT id, source, target, ${costSql} AS cost, ${costSql} AS reverse_cost FROM route_edges`;
    const rows = await query<{ lat: number; lng: number; lengthM: number | null; db: number | null }>(
      `SELECT ST_Y(v.geom) AS lat, ST_X(v.geom) AS lng, r.length_m AS "lengthM", r.db
       FROM pgr_dijkstra($1::text, $2::bigint, $3::bigint, false) d
       JOIN road_vertices v ON v.id = d.node
       LEFT JOIN route_edges r ON r.id = d.edge  -- ostatni wierzchołek nie ma krawędzi wychodzącej (edge = -1)
       ORDER BY d.path_seq`,
      [edgesSql, startId, endId],
    );
    if (rows.length === 0) throw new NotFoundException('No walking route found between these points');

    let pathM = 0;
    let weighted = 0;
    let maxDb = -Infinity;
    for (const r of rows) {
      if (r.lengthM === null || r.db === null) continue;
      pathM += r.lengthM;
      weighted += r.db * r.lengthM;
      maxDb = Math.max(maxDb, r.db);
    }
    return {
      coordinates: rows.map((r): [number, number] => [r.lat, r.lng]),
      pathM,
      avgDb: pathM > 0 ? Math.round((weighted / pathM) * 10) / 10 : null,
      maxDb: Number.isFinite(maxDb) ? Math.round(maxDb * 10) / 10 : null,
    };
  }

  /** Doklejamy punkty wskazane przez użytkownika (mogą leżeć kilkadziesiąt metrów od drogi) i liczymy dystans oraz czas. */
  private toLeg(path: PathResult, from: LatLng, to: LatLng, start: Snapped, end: Snapped): RouteLeg {
    const distanceM = path.pathM + start.dist + end.dist;
    return {
      coordinates: [[from.lat, from.lng], ...path.coordinates, [to.lat, to.lng]],
      distanceM: Math.round(distanceM),
      durationMin: this.minutes(distanceM),
      avgDb: path.avgDb,
      maxDb: path.maxDb,
    };
  }

  /** Najbliższy wierzchołek grafu (indeks GIST + operator <->). Odrzuca punkty zbyt odległe od dróg. */
  private async snap(point: LatLng): Promise<Snapped> {
    const [row] = await this.db.query<Snapped>(
      `SELECT v.id::float8 AS id,
              ST_Distance(v.geom::geography, ST_SetSRID(ST_MakePoint($1::float8, $2::float8), 4326)::geography) AS dist
       FROM road_vertices v
       ORDER BY v.geom <-> ST_SetSRID(ST_MakePoint($1::float8, $2::float8), 4326)
       LIMIT 1`,
      [point.lng, point.lat], // ST_MakePoint(długość, szerokość)
    );
    if (!row) throw this.notImported();
    if (row.dist > MAX_SNAP_M) throw new BadRequestException('Point is too far from the road network');
    return row;
  }

  /** Prostokąt wokół startu i celu z zapasem (przynajmniej ~2 km, a przy dłuższych trasach pół ich rozpiętości). */
  private bbox(a: LatLng, b: LatLng) {
    const pad = Math.max(0.02, 0.5 * Math.max(Math.abs(a.lat - b.lat), Math.abs(a.lng - b.lng)));
    return {
      west: Math.min(a.lng, b.lng) - pad,
      south: Math.min(a.lat, b.lat) - pad,
      east: Math.max(a.lng, b.lng) + pad,
      north: Math.max(a.lat, b.lat) + pad,
    };
  }

  /**
   * Zapytanie o krawędzie przekazywane do pgr_dijkstra (najkrótsza trasa). Ograniczamy je do prostokąta wokół startu
   * i celu, żeby algorytm nie ładował całej sieci dróg przy każdym zapytaniu. Wstawiamy tylko liczby z własnych obliczeń.
   */
  private edgesSql(a: LatLng, b: LatLng): string {
    const { west, south, east, north } = this.bbox(a, b);
    return (
      `SELECT id, source, target, length_m AS cost, length_m AS reverse_cost FROM road_edges ` +
      `WHERE geom && ST_MakeEnvelope(${west.toFixed(6)}, ${south.toFixed(6)}, ${east.toFixed(6)}, ${north.toFixed(6)}, 4326)`
    );
  }

  private minutes(distanceM: number): number {
    return Math.max(1, Math.round(distanceM / WALK_SPEED_M_PER_MIN));
  }

  private notImported() {
    return new ServiceUnavailableException('Road network is not imported yet (run: npm run import:osm)');
  }
}
