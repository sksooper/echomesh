import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

export interface Kpi {
  hours: number;
  avgDb: number | null;
  sensorsOnline: number;
  sensorsTotal: number;
  /** Liczba alertów w zakresie czasu. */
  anomalies: number;
  /** Godzina doby (czas lokalny) o najwyższym średnim hałasie. */
  peakHour: { hour: number; avgDb: number } | null;
}

export interface HourlyPoint {
  hour: Date;
  sensorId: number;
  sensorName: string;
  avgDb: number;
  maxDb: number;
  count: number;
}

const STALE_MINUTES = Number(process.env.STALE_MINUTES ?? 60);

@Injectable()
export class StatsService {
  constructor(private db: DbService) {}

  /** Wskaźniki do kart KPI na pulpicie analityka. */
  async kpi(hours: number): Promise<Kpi> {
    const [avg] = await this.db.query<{ avgDb: number | null }>(
      `SELECT round(avg(db_level), 1)::float8 AS "avgDb"
       FROM measurements WHERE "timestamp" > now() - make_interval(hours => $1::int)`,
      [hours],
    );
    // "online" = aktywny czujnik ze świeżym odczytem (ta sama reguła co szary znacznik na mapie)
    const [sensors] = await this.db.query<{ online: number; total: number }>(
      `SELECT count(*) FILTER (WHERE s.status = 'active' AND m."timestamp" > now() - make_interval(mins => $1::int))::int AS online,
              count(*)::int AS total
       FROM sensors s
       LEFT JOIN LATERAL (
         SELECT "timestamp" FROM measurements WHERE sensor_id = s.id ORDER BY "timestamp" DESC LIMIT 1
       ) m ON true`,
      [STALE_MINUTES],
    );
    const [alerts] = await this.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM alerts WHERE created_at > now() - make_interval(hours => $1::int)`,
      [hours],
    );
    const [peak] = await this.db.query<{ hour: number; avgDb: number }>(
      `SELECT date_part('hour', "timestamp" AT TIME ZONE 'Europe/Warsaw')::int AS hour,
              round(avg(db_level), 1)::float8 AS "avgDb"
       FROM measurements WHERE "timestamp" > now() - make_interval(hours => $1::int)
       GROUP BY 1 ORDER BY 2 DESC LIMIT 1`,
      [hours],
    );
    return {
      hours,
      avgDb: avg?.avgDb ?? null,
      sensorsOnline: sensors.online,
      sensorsTotal: sensors.total,
      anomalies: alerts.n,
      peakHour: peak ?? null,
    };
  }

  /** Średnie godzinowe poziomy hałasu per czujnik — dane do wykresu i do eksportu CSV. */
  hourly(hours: number, sensorId?: number): Promise<HourlyPoint[]> {
    const params: unknown[] = [hours];
    let sensorFilter = '';
    if (sensorId !== undefined) {
      params.push(sensorId);
      sensorFilter = 'AND m.sensor_id = $2';
    }
    return this.db.query<HourlyPoint>(
      `SELECT date_trunc('hour', m."timestamp") AS hour,
              m.sensor_id AS "sensorId",
              s.name AS "sensorName",
              round(avg(m.db_level), 1)::float8 AS "avgDb",
              max(m.db_level)::float8 AS "maxDb",
              count(*)::int AS count
       FROM measurements m
       JOIN sensors s ON s.id = m.sensor_id
       WHERE m."timestamp" > now() - make_interval(hours => $1::int) ${sensorFilter}
       GROUP BY 1, 2, 3
       ORDER BY 1, 2`,
      params,
    );
  }
}
