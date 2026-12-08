import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import type { NoiseType, Setting } from '../chatbot/analysis';
import { LlmService } from '../chatbot/llm.service';
import type { CityEvent } from '../city-events/city-events.service';
import { DbService } from '../db/db.service';
import type { Lang } from '../i18n/i18n';
import { KB_SCHEMA_SQL, KB_UPSERT_SQL, kbSearchSql } from './kb-schema';
import { Horizon, KNOWLEDGE_BASE, Measure } from './knowledge-base';
import { isNight, pickEntries, PlanStep, recommendedMeasures, rulesSteps, ScoredEntry, toTsQuery, TYPICAL_DB } from './plan';
import { buildPlanMessages, validatePlan } from './plan-llm';

// Czujnik "w pobliżu": do 800 m od miejsca zgłoszenia, z odczytem nie starszym niż 15 min
const SENSOR_RADIUS_M = 800;
const SENSOR_FRESH_MIN = 15;

/** Plan ochrony przed hałasem dołączany do odpowiedzi chatbota. */
export interface ProtectionPlan {
  /** Szacowany poziom hałasu na zewnątrz (dB) — punkt wyjścia dla kalkulatora na froncie. */
  outdoorDb: number;
  /** Skąd ten poziom: najbliższy czujnik albo typowa wartość dla rodzaju hałasu. */
  level: { kind: 'sensor'; sensorName: string; distanceM: number } | { kind: 'typical' };
  setting: Setting | null;
  night: boolean;
  /** Koniec zaplanowanego wydarzenia (hałas ma znany koniec). */
  event: { title: string; endsAt: string } | null;
  steps: PlanStep[];
  /** Wpisy bazy wiedzy użyte w planie, w kolejności numeracji [1], [2]… */
  sources: { id: string; title: string; source: string }[];
  /** Środki polecone w planie (kalkulator zaznacza je na start). */
  measures: Measure[];
  composedBy: 'llm' | 'rules';
}

export interface PlanInput {
  message: string;
  lat: number;
  lng: number;
  noiseType: NoiseType | null;
  setting: Setting | null;
  occurredAt: Date;
  event: CityEvent | null;
}

/** Wpis bazy wiedzy z ocenami (widok administratora). */
export interface KbListItem {
  id: string;
  horizon: Horizon;
  noiseTypes: string[];
  title: string;
  source: string;
  helpful: number;
  notHelpful: number;
}

@Injectable()
export class ProtectionService implements OnModuleInit {
  private readonly log = new Logger(ProtectionService.name);

  constructor(
    private db: DbService,
    private llm: LlmService,
  ) {}

  /** Przy starcie: tabele bazy wiedzy + synchronizacja wpisów z pliku knowledge-base.ts (usuwa też wpisy skasowane z pliku). */
  async onModuleInit() {
    try {
      await this.db.query(KB_SCHEMA_SQL);
      for (const e of KNOWLEDGE_BASE) {
        await this.db.query(KB_UPSERT_SQL, [
          e.id, e.horizon, e.noiseTypes, e.night, e.setting, e.forEvent, e.measure, e.source,
          e.title.pl, e.title.en, e.title.uk, e.text.pl, e.text.en, e.text.uk,
        ]);
      }
      await this.db.query('DELETE FROM kb_entries WHERE NOT (id = ANY($1::text[]))', [KNOWLEDGE_BASE.map((e) => e.id)]);
      this.log.log(`Baza wiedzy: ${KNOWLEDGE_BASE.length} wpisów`);
    } catch (e) {
      this.log.warn(`Nie udało się przygotować bazy wiedzy: ${(e as Error).message}`);
    }
  }

  /**
   * RAG: (1) kontekst zgłoszenia — noc, poziom hałasu z najbliższego czujnika, koniec wydarzenia;
   * (2) wyszukanie wpisów bazy wiedzy (tagi + pełnotekstowo + oceny); (3) plan — z LLM, który układa wpisy w kroki,
   * albo z reguł (każdy wpis = krok). Błąd nigdy nie psuje zgłoszenia: wywołujący dostaje wtedy null.
   */
  async buildPlan(input: PlanInput, lang: Lang): Promise<ProtectionPlan> {
    const noiseType: NoiseType = input.noiseType ?? 'other';
    const night = isNight(input.occurredAt);
    const sensor = await this.nearestSensor(input.lat, input.lng);
    const outdoorDb = sensor ? Math.max(sensor.db, 0) : TYPICAL_DB[noiseType];
    const event = input.event ? { title: input.event.title, endsAt: input.event.endTime.toISOString() } : null;

    const ranked = await this.db.query<ScoredEntry>(kbSearchSql(lang), [
      noiseType,
      night,
      input.setting,
      input.event !== null,
      toTsQuery(input.message),
    ]);
    const entries = pickEntries(ranked);

    let steps: PlanStep[] | null = null;
    if (this.llm.enabled && entries.length > 0) {
      const endsAt = input.event
        ? new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(input.event.endTime)
        : '';
      const messages = buildPlanMessages(
        {
          noiseType,
          night,
          outdoorDb,
          levelFrom: sensor ? `sensor "${sensor.name}", ${Math.round(sensor.distanceM)} m away` : 'typical level for this noise type',
          setting: input.setting,
          event: input.event ? { title: input.event.title, endsAt } : null,
        },
        entries,
        lang,
      );
      steps = validatePlan(await this.llm.completeJson(messages, 600), entries.map((e) => e.id));
      if (!steps) this.log.warn('Plan z LLM niedostępny lub niepoprawny; używam planu z reguł');
    }
    const composedBy = steps ? 'llm' : 'rules';
    steps ??= rulesSteps(entries);

    // źródła w kolejności pierwszego użycia w krokach (numeracja [1], [2]… na froncie)
    const usedIds = [...new Set(steps.flatMap((s) => s.sources))];
    const byId = new Map(entries.map((e) => [e.id, e]));
    return {
      outdoorDb: Math.round(outdoorDb * 10) / 10,
      level: sensor ? { kind: 'sensor', sensorName: sensor.name, distanceM: Math.round(sensor.distanceM) } : { kind: 'typical' },
      setting: input.setting,
      night,
      event,
      steps,
      sources: usedIds.map((id) => ({ id, title: byId.get(id)!.title, source: byId.get(id)!.source })),
      measures: recommendedMeasures(entries),
      composedBy,
    };
  }

  /** Ocena planu 👍/👎 przez autora zgłoszenia (ostatnia ocena zastępuje poprzednią). */
  async feedback(userId: number, reportId: number, helpful: boolean, entryIds: string[]): Promise<{ ok: true }> {
    const [own] = await this.db.query<{ id: number }>('SELECT id FROM chat_reports WHERE id = $1 AND user_id = $2', [reportId, userId]);
    if (!own) throw new NotFoundException('Report not found'); // cudze zgłoszenie = jak nieistniejące
    const known = new Set(KNOWLEDGE_BASE.map((e) => e.id));
    const ids = [...new Set(entryIds.filter((id) => known.has(id)))];
    await this.db.query(
      `INSERT INTO kb_feedback (report_id, user_id, entry_ids, helpful) VALUES ($1, $2, $3::text[], $4)
       ON CONFLICT (report_id, user_id) DO UPDATE SET entry_ids = EXCLUDED.entry_ids, helpful = EXCLUDED.helpful, created_at = now()`,
      [reportId, userId, ids, helpful],
    );
    return { ok: true };
  }

  /** Baza wiedzy z liczbą ocen (panel administratora). */
  list(lang: Lang): Promise<KbListItem[]> {
    return this.db.query<KbListItem>(
      `SELECT k.id, k.horizon, k.noise_types AS "noiseTypes", k.title_${lang} AS title, k.source,
              count(fb.*) FILTER (WHERE fb.helpful)::int     AS helpful,
              count(fb.*) FILTER (WHERE NOT fb.helpful)::int AS "notHelpful"
       FROM kb_entries k
       LEFT JOIN kb_feedback fb ON k.id = ANY(fb.entry_ids)
       GROUP BY k.id
       ORDER BY array_position(ARRAY['now', 'tonight', 'recurring'], k.horizon), k.id`,
    );
  }

  /** Najbliższy aktywny czujnik ze świeżym odczytem w promieniu SENSOR_RADIUS_M (albo null). */
  private async nearestSensor(lat: number, lng: number) {
    const [row] = await this.db.query<{ name: string; db: number; distanceM: number }>(
      `SELECT s.name, m.db_level::float8 AS db,
              ST_Distance(s.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS "distanceM"
       FROM sensors s
       JOIN LATERAL (SELECT db_level, "timestamp" FROM measurements WHERE sensor_id = s.id ORDER BY "timestamp" DESC LIMIT 1) m ON true
       WHERE s.status = 'active'
         AND m."timestamp" > now() - make_interval(mins => $3)
         AND ST_DWithin(s.location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $4)
       ORDER BY "distanceM"
       LIMIT 1`,
      [lng, lat, SENSOR_FRESH_MIN, SENSOR_RADIUS_M],
    );
    return row ?? null;
  }
}
