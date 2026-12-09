import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { nearestSensor, NearbySensor } from '../sensors/nearest-sensor';
import { dayType, warsawClock } from './clock';
import type { Mode } from './gtfs';
import { transitLeq } from './noise';
import { TRANSIT_SCHEMA_SQL } from './transit-schema';

// Ile najbliższych odjazdów i jak daleko w przód (minuty) szukamy
const DEPARTURES_LIMIT = 10;
const DEPARTURES_WINDOW_MIN = 180;

export interface FeedInfo {
  validFrom: string | null;
  validTo: string | null;
  importedAt: string;
  /** Rozkład po terminie ważności — odjazdy liczone jako "typowy tydzień" (mogą się różnić od aktualnych). */
  expired: boolean;
}

export interface StopDepartures {
  stop: { id: string; code: string; name: string; lat: number; lng: number };
  departures: { route: string; mode: Mode; headsign: string; time: string; inMin: number }[];
  noise: {
    /** Szacowany hałas komunikacji przy przystanku w bieżącej godzinie (model z rozkładu), null = brak kursów. */
    transitDb: number | null;
    vehiclesPerHour: number;
    sensor: NearbySensor | null;
  };
  feed: FeedInfo | null;
}

export interface TransitSegment {
  id: number;
  /** Przebieg [szerokość, długość]. */
  coords: [number, number][];
  /** Liczba przejazdów: 3 typy dni × 24 godziny; null = na odcinku nie jeżdżą pojazdy tego rodzaju. */
  tram: number[] | null;
  bus: number[] | null;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

@Injectable()
export class TransitService implements OnModuleInit {
  private readonly log = new Logger(TransitService.name);

  constructor(private db: DbService) {}

  // tabele muszą istnieć, zanim ktoś zaimportuje rozkład — wtedy API po prostu zwraca puste listy
  async onModuleInit() {
    try {
      await this.db.query(TRANSIT_SCHEMA_SQL);
    } catch (e) {
      this.log.warn(`Nie udało się przygotować tabel komunikacji: ${(e as Error).message}`);
    }
  }

  async feed(now = new Date()): Promise<FeedInfo | null> {
    const [row] = await this.db.query<{ validFrom: string | null; validTo: string | null; importedAt: Date }>(
      `SELECT to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_to, 'YYYY-MM-DD') AS "validTo", imported_at AS "importedAt"
       FROM transit_feed`,
    );
    if (!row) return null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(now); // YYYY-MM-DD
    return { ...row, importedAt: row.importedAt.toISOString(), expired: row.validTo !== null && row.validTo < today };
  }

  stops() {
    return this.db.query<{ id: string; code: string; name: string; lat: number; lng: number }>(
      `SELECT id, code, name, ST_Y(location) AS lat, ST_X(location) AS lng FROM transit_stops ORDER BY name, code`,
    );
  }

  /**
   * Najbliższe odjazdy z przystanku. Kursy z rozkładu mają godzinę względem "swojego" dnia, więc szukamy w trzech
   * dniach: dzisiaj, wczoraj (kursy nocne po północy, np. 25:10) i jutro (gdy jest późny wieczór).
   */
  async departures(stopId: string, now = new Date()): Promise<StopDepartures> {
    const [stop] = await this.db.query<StopDepartures['stop']>(
      `SELECT id, code, name, ST_Y(location) AS lat, ST_X(location) AS lng FROM transit_stops WHERE id = $1`,
      [stopId],
    );
    if (!stop) throw new NotFoundException(`Stop ${stopId} not found`);

    const clock = warsawClock(now);
    const bit = (weekday: number) => 1 << ((weekday + 7) % 7);
    const rows = await this.db.query<{ route: string; mode: Mode; headsign: string; at: number }>(
      `SELECT route, mode, headsign, at FROM (
         SELECT route, mode, headsign, dep_min        AS at FROM transit_departures WHERE stop_id = $1 AND days & $2 <> 0
         UNION ALL
         SELECT route, mode, headsign, dep_min - 1440 AS at FROM transit_departures WHERE stop_id = $1 AND days & $3 <> 0 AND dep_min >= 1440
         UNION ALL
         SELECT route, mode, headsign, dep_min + 1440 AS at FROM transit_departures WHERE stop_id = $1 AND days & $4 <> 0
       ) d
       WHERE at >= $5::int AND at < $5::int + $6::int
       ORDER BY at, route
       LIMIT $7`,
      [stopId, bit(clock.weekday), bit(clock.weekday - 1), bit(clock.weekday + 1), clock.minutes, DEPARTURES_WINDOW_MIN, DEPARTURES_LIMIT],
    );

    // hałas komunikacji: najgłośniejszy odcinek dochodzący do przystanku lub z niego wychodzący, w tej godzinie
    const slot = dayType(clock.weekday) * 24 + Math.floor(clock.minutes / 60) + 1; // tablice PostgreSQL liczą od 1
    const segments = await this.db.query<{ tram: number; bus: number }>(
      `SELECT tram[$2] AS tram, bus[$2] AS bus FROM transit_segments WHERE from_stop = $1 OR to_stop = $1`,
      [stopId, slot],
    );
    let transitDb: number | null = null;
    let vehiclesPerHour = 0;
    for (const s of segments) {
      const db = transitLeq(s.tram, s.bus);
      if (db !== null && (transitDb === null || db > transitDb)) {
        transitDb = db;
        vehiclesPerHour = s.tram + s.bus;
      }
    }

    return {
      stop,
      departures: rows.map((r) => ({ route: r.route, mode: r.mode, headsign: r.headsign, time: hhmm((r.at + 1440) % 1440), inMin: r.at - clock.minutes })),
      noise: { transitDb, vehiclesPerHour, sensor: await nearestSensor(this.db, stop.lat, stop.lng, 300) },
      feed: await this.feed(now),
    };
  }

  /** Wszystkie odcinki z liczbą przejazdów — frontend liczy z nich hałas dla wybranej godziny i typu dnia. */
  async segments(): Promise<{ feed: FeedInfo | null; segments: TransitSegment[] }> {
    const rows = await this.db.query<{ id: number; geo: { coordinates: [number, number][] }; tram: number[]; bus: number[] }>(
      `SELECT id, ST_AsGeoJSON(geom, 5)::json AS geo, tram, bus FROM transit_segments ORDER BY id`,
    );
    const anyVehicle = (counts: number[]) => counts.some((n) => n > 0);
    return {
      feed: await this.feed(),
      segments: rows.map((r) => ({
        id: r.id,
        coords: r.geo.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]), // GeoJSON ma kolejność [lng, lat]
        tram: anyVehicle(r.tram) ? r.tram : null,
        bus: anyVehicle(r.bus) ? r.bus : null,
      })),
    };
  }
}
