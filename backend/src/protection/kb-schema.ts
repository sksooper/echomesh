/*
 * Tabele bazy wiedzy (RAG). Tworzone przy starcie backendu (CREATE … IF NOT EXISTS), więc nie trzeba kasować bazy.
 *
 *  kb_entries  — kopia pliku knowledge-base.ts (synchronizowana przy każdym starcie) + kolumna tsv do wyszukiwania
 *                pełnotekstowego (tytuły i treści we wszystkich trzech językach, konfiguracja 'simple' — bez odmiany).
 *  kb_feedback — oceny planów 👍/👎: które wpisy były w planie i czy pomógł. Ranking nagradza wpisy z dobrymi ocenami.
 */
export const KB_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS kb_entries (
  id          TEXT PRIMARY KEY,
  horizon     TEXT NOT NULL CHECK (horizon IN ('now', 'tonight', 'recurring')),
  noise_types TEXT[] NOT NULL DEFAULT '{}',
  night       BOOLEAN,
  setting     TEXT,
  for_event   BOOLEAN,
  measure     TEXT,
  source      TEXT NOT NULL,
  title_pl    TEXT NOT NULL,
  title_en    TEXT NOT NULL,
  title_uk    TEXT NOT NULL,
  text_pl     TEXT NOT NULL,
  text_en     TEXT NOT NULL,
  text_uk     TEXT NOT NULL,
  tsv         tsvector GENERATED ALWAYS AS (
                to_tsvector('simple', title_pl || ' ' || text_pl || ' ' || title_en || ' ' || text_en || ' ' || title_uk || ' ' || text_uk)
              ) STORED
);
CREATE INDEX IF NOT EXISTS kb_entries_tsv_idx ON kb_entries USING GIN (tsv);

CREATE TABLE IF NOT EXISTS kb_feedback (
  report_id  INT NOT NULL REFERENCES chat_reports(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_ids  TEXT[] NOT NULL,
  helpful    BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, user_id)  -- jedna (ostatnia) ocena planu na użytkownika
);
`;

/** Wstawia lub aktualizuje jeden wpis (synchronizacja z pliku). */
export const KB_UPSERT_SQL = `
INSERT INTO kb_entries (id, horizon, noise_types, night, setting, for_event, measure, source,
                        title_pl, title_en, title_uk, text_pl, text_en, text_uk)
VALUES ($1, $2, $3::text[], $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
ON CONFLICT (id) DO UPDATE SET
  horizon = EXCLUDED.horizon, noise_types = EXCLUDED.noise_types, night = EXCLUDED.night, setting = EXCLUDED.setting,
  for_event = EXCLUDED.for_event, measure = EXCLUDED.measure, source = EXCLUDED.source,
  title_pl = EXCLUDED.title_pl, title_en = EXCLUDED.title_en, title_uk = EXCLUDED.title_uk,
  text_pl = EXCLUDED.text_pl, text_en = EXCLUDED.text_en, text_uk = EXCLUDED.text_uk
`;

/**
 * Wyszukiwanie (R w RAG) — ranking hybrydowy: dopasowanie tagów do kontekstu zgłoszenia + trafność pełnotekstowa
 * względem treści zgłoszenia + premia z ocen użytkowników. Kolumny tytułu i treści wybiera kod (pl / en / uk).
 * Parametry: $1 typ hałasu, $2 noc?, $3 miejsce (outdoor / indoor / null), $4 zaplanowane wydarzenie?,
 * $5 zapytanie tsquery z treści zgłoszenia (null = brak słów).
 */
export function kbSearchSql(lang: 'pl' | 'en' | 'uk'): string {
  return `
SELECT k.id, k.horizon, k.measure, k.source, k.title_${lang} AS title, k.text_${lang} AS text,
       ( CASE WHEN $1::text = ANY(k.noise_types) THEN 3 WHEN cardinality(k.noise_types) = 0 THEN 1 ELSE 0 END
       + CASE WHEN k.night IS NULL THEN 0 WHEN k.night = $2::boolean THEN 2 ELSE -10 END
       + CASE WHEN k.setting IS NULL OR $3::text IS NULL THEN 0 WHEN k.setting = $3::text THEN 2 ELSE -10 END
       + CASE WHEN k.for_event IS NULL THEN 0 WHEN k.for_event = $4::boolean THEN 3 ELSE -10 END
       + CASE WHEN $5::text IS NULL THEN 0 ELSE 5 * ts_rank(k.tsv, to_tsquery('simple', $5::text)) END
       + COALESCE(f.boost, 0)
       )::float8 AS score
FROM kb_entries k
LEFT JOIN (
  -- premia z ocen: (👍 − 👎) / (liczba ocen + 5) × 2 — kilka ocen nie przewraca rankingu, wiele już tak
  SELECT e AS entry_id, sum(CASE WHEN fb.helpful THEN 1 ELSE -1 END)::float8 / (count(*) + 5) * 2 AS boost
  FROM kb_feedback fb, unnest(fb.entry_ids) AS e
  GROUP BY e
) f ON f.entry_id = k.id
WHERE cardinality(k.noise_types) = 0 OR $1::text = ANY(k.noise_types)
ORDER BY score DESC, k.id`;
}
