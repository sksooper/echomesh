/*
 * Czyste funkcje planu ochrony przed hałasem (bez bazy i HTTP, testy w plan.test.ts):
 * kontekst zgłoszenia (noc?, typowy poziom hałasu), zapytanie pełnotekstowe z treści, wybór wpisów z rankingu
 * i plan "z reguł" (gdy LLM jest wyłączony lub zawiedzie).
 */
import type { NoiseType } from '../chatbot/analysis';
import type { Horizon, Measure } from './knowledge-base';

/** Wpis bazy wiedzy z wynikiem rankingu (wiersz zapytania kbSearchSql). */
export interface ScoredEntry {
  id: string;
  horizon: Horizon;
  measure: Measure | null;
  source: string;
  title: string;
  text: string;
  score: number;
}

export interface PlanStep {
  horizon: Horizon;
  text: string;
  /** Id wpisów bazy wiedzy, na których opiera się krok (pokazywane jako [1], [2]…). */
  sources: string[];
}

/** Cisza nocna 22:00–6:00 czasu wrocławskiego. */
export function isNight(date: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }).format(date));
  return hour >= 22 || hour < 6;
}

/** Typowy poziom hałasu (dB) danego rodzaju, gdy w pobliżu nie ma czujnika ze świeżym odczytem — szacunek. */
export const TYPICAL_DB: Record<NoiseType, number> = {
  music: 75,
  construction: 85,
  traffic: 70,
  alarm: 85,
  fireworks: 90,
  voices: 70,
  animals: 65,
  other: 65,
};

/**
 * Zapytanie tsquery z treści zgłoszenia: słowa od 4 liter, ucięte do 5 liter z prefiksem (:*), połączone OR.
 * Ucięcie działa jak proste "sprowadzanie do rdzenia": muzyka / muzyki / muzyką -> muzyk:*. Brak słów = null.
 */
export function toTsQuery(message: string): string | null {
  const words = (message.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((w) => w.slice(0, 5));
  const unique = [...new Set(words)].slice(0, 12);
  return unique.length > 0 ? unique.map((w) => `${w}:*`).join(' | ') : null;
}

/** Ile wpisów każdego rodzaju trafia do planu. */
export const QUOTA: Record<Horizon, number> = { now: 2, tonight: 2, recurring: 2 };

/** Najlepsze wpisy (ranking malejąco) z limitem na każdy horyzont; wpisy z ujemnym wynikiem odpadają. */
export function pickEntries(ranked: ScoredEntry[]): ScoredEntry[] {
  const used: Record<Horizon, number> = { now: 0, tonight: 0, recurring: 0 };
  const picked: ScoredEntry[] = [];
  for (const entry of ranked) {
    if (entry.score <= 0 || used[entry.horizon] >= QUOTA[entry.horizon]) continue;
    used[entry.horizon]++;
    picked.push(entry);
  }
  // kolejność w planie: teraz -> tej nocy -> gdy się powtarza
  const order: Horizon[] = ['now', 'tonight', 'recurring'];
  return picked.sort((a, b) => order.indexOf(a.horizon) - order.indexOf(b.horizon));
}

/** Plan bez LLM: każdy wybrany wpis to jeden krok z jego własną treścią. */
export function rulesSteps(entries: ScoredEntry[]): PlanStep[] {
  return entries.map((e) => ({ horizon: e.horizon, text: e.text, sources: [e.id] }));
}

/** Środki polecone w planie — kalkulator na froncie zaznacza je na start. */
export function recommendedMeasures(entries: ScoredEntry[]): Measure[] {
  return [...new Set(entries.map((e) => e.measure).filter((m): m is Measure => m !== null))];
}
