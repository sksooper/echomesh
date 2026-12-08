import type { Measure } from '../api';

/*
 * Kalkulator ekspozycji: ile hałasu dociera do ucha po zastosowaniu wybranych środków ochrony.
 * To przybliżenie (typowe wartości z akustyki budowlanej i norm ochronników słuchu), a nie pomiar —
 * ma pokazać, który środek daje najwięcej i czy razem wystarczą do snu.
 */

/** Ile decybeli odejmuje środek. Szum nie obniża poziomu — maskuje hałas, więc tu 0 (opis w interfejsie). */
export const MEASURE_DB: Record<Measure, number> = {
  window: 15, // zamknięte okno zamiast uchylonego: ok. 25 dB zamiast ok. 10 dB tłumienia
  room: 7, // pokój po cichej stronie budynku
  earplugs: 20, // piankowe zatyczki dobrze założone (w praktyce mniej niż SNR z opakowania)
  whiteNoise: 0,
};

/** Tłumienie bez żadnych środków: uchylone okno (hałas z zewnątrz) albo ściana / strop (hałas z budynku). */
const BASE_OUTDOOR = 10;
const BASE_INDOOR = 25;

/** Zalecenia WHO dla wnętrz: sypialnia nocą 30 dB, pokój dzienny 35 dB (Guidelines for Community Noise, 1999). */
export const whoLimit = (night: boolean) => (night ? 30 : 35);

export type Verdict = 'ok' | 'warn' | 'bad';

export interface Exposure {
  /** Szacowany poziom przy uchu (dB). */
  earDb: number;
  limit: number;
  verdict: Verdict;
}

/** Środki, które mają sens w danej sytuacji: zamknięte okno nie pomoże na hałas z mieszkania za ścianą. */
export function availableMeasures(setting: 'outdoor' | 'indoor' | null): Measure[] {
  return setting === 'indoor' ? ['room', 'earplugs', 'whiteNoise'] : ['window', 'room', 'earplugs', 'whiteNoise'];
}

export function exposure(sourceDb: number, setting: 'outdoor' | 'indoor' | null, measures: Measure[], night: boolean): Exposure {
  const allowed = availableMeasures(setting);
  const reduction =
    (setting === 'indoor' ? BASE_INDOOR : BASE_OUTDOOR) +
    measures.filter((m) => allowed.includes(m)).reduce((sum, m) => sum + MEASURE_DB[m], 0);
  // poniżej ok. 20 dB jest już tło (oddech, lodówka) — niżej nie schodzimy
  const earDb = Math.max(20, Math.round(sourceDb - reduction));
  const limit = whoLimit(night);
  return { earDb, limit, verdict: earDb <= limit ? 'ok' : earDb <= limit + 10 ? 'warn' : 'bad' };
}
