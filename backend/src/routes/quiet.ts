/*
 * Czysta logika "cichej trasy" (bez bazy i HTTP — łatwa do testowania):
 *  - poziomy wrażliwości na hałas,
 *  - wzór na koszt krawędzi jako fragment SQL,
 *  - limit objazdu i automatyczne zmniejszanie wrażliwości.
 */

export type SensitivityLevel = 'low' | 'medium' | 'high';

/** Współczynnik kary za hałas: im większy, tym mocniej trasa omija głośne ulice. */
export const SENSITIVITY: Record<SensitivityLevel, number> = { low: 1, medium: 2.5, high: 6 };

/** Wartości domyślne, gdy żądanie ich nie podaje (limit objazdu +50%, średnia wrażliwość). */
export const DEFAULT_SENSITIVITY: SensitivityLevel = 'medium';
export const DEFAULT_MAX_DETOUR = 0.5;

/** Tło miejskie (dB) — hałas poniżej tego poziomu nie jest karany. */
export const BACKGROUND_DB = 50;

/**
 * Koszt przejścia krawędzi dla algorytmu Dijkstry (fragment SQL; kolumny length_m i db z tabeli route_edges):
 *
 *   koszt = długość × (1 + wrażliwość × ((dB − 50) / 10)²)
 *
 * Przy 55 dB ulica jest ~1,25× droższa niż przy tle, przy 75 dB ~7,25× (dla wrażliwości 1) — kwadrat sprawia,
 * że kara rośnie szybko tylko dla naprawdę głośnych miejsc. GREATEST(…, 0): cichsze niż tło nie dostaje bonusu.
 * Wstawiamy do SQL wyłącznie liczbę z własnych obliczeń (sprawdzoną poniżej), nigdy tekst od użytkownika.
 */
export function edgeCostSql(sensitivity: number): string {
  if (!Number.isFinite(sensitivity) || sensitivity < 0) throw new Error(`Niepoprawna wrażliwość: ${sensitivity}`);
  if (sensitivity === 0) return 'length_m'; // bez kary = zwykła najkrótsza trasa
  return `length_m * (1 + ${sensitivity} * power(GREATEST(db - ${BACKGROUND_DB}, 0) / 10, 2))`;
}

/** Czy trasa cicha mieści się w limicie objazdu względem najkrótszej? `maxDetour` = 0.5 oznacza +50%; null = bez limitu. */
export function withinDetour(quietM: number, directM: number, maxDetour: number | null): boolean {
  if (maxDetour === null) return true;
  return quietM <= directM * (1 + maxDetour) + 1e-6;
}

/** Wrażliwości do wypróbowania: pierwotna, potem co raz o połowę mniejsza (łącznie `halvings` zmniejszeń). */
export function sensitivityLadder(initial: number, halvings = 5): number[] {
  return Array.from({ length: halvings + 1 }, (_, i) => initial / 2 ** i);
}

export interface QuietChoice<T> {
  /** Wybrana trasa albo null, gdy żadna cicha nie mieści się w limicie (wtedy zostaje najkrótsza). */
  route: T | null;
  /** Wrażliwość, przy której trasa mieści się w limicie (0, gdy nie udało się żadną). */
  sensitivity: number;
  /** Czy trzeba było zmniejszyć wrażliwość z powodu limitu objazdu. */
  limited: boolean;
}

/**
 * Szuka najcichszej trasy mieszczącej się w limicie objazdu: próbuje pierwotnej wrażliwości, a gdy trasa jest za długa,
 * zmniejsza ją o połowę i liczy ponownie (maks. 5 razy). `compute` liczy trasę dla danej wrażliwości.
 */
export async function chooseQuietRoute<T extends { pathM: number }>(
  initial: number,
  directM: number,
  maxDetour: number | null,
  compute: (sensitivity: number) => Promise<T>,
): Promise<QuietChoice<T>> {
  const ladder = sensitivityLadder(initial);
  for (let i = 0; i < ladder.length; i++) {
    const route = await compute(ladder[i]);
    if (withinDetour(route.pathM, directM, maxDetour)) return { route, sensitivity: ladder[i], limited: i > 0 };
  }
  return { route: null, sensitivity: 0, limited: true };
}
