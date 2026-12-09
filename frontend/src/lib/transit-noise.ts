import type { TransitSegment } from '../api';

/*
 * Hałas komunikacji miejskiej z rozkładu jazdy — ten sam uproszczony model co w backendzie
 * (backend/src/transit/noise.ts): każdy przejazd to porcja energii o poziomie SEL, a LAeq,1h to ich suma
 * rozłożona na godzinę. Tramwaj ok. 84 dB, autobus ok. 80 dB (SEL ok. 10 m od toru / pasa).
 */
const SEL_TRAM_DB = 84;
const SEL_BUS_DB = 80;

/** Typ dnia: 0 = dzień roboczy, 1 = sobota, 2 = niedziela (jak w danych z backendu). */
export type DayType = 0 | 1 | 2;
export type TransitTime = { day: DayType; hour: number };

export function transitLeq(trams: number, buses: number): number | null {
  const energy = trams * 10 ** (SEL_TRAM_DB / 10) + buses * 10 ** (SEL_BUS_DB / 10);
  return energy > 0 ? 10 * Math.log10(energy / 3600) : null;
}

/** Liczba przejazdów na odcinku w wybranym typie dnia i godzinie. */
export function vehiclesAt(segment: TransitSegment, time: TransitTime): { trams: number; buses: number } {
  const i = time.day * 24 + time.hour;
  return { trams: segment.tram?.[i] ?? 0, buses: segment.bus?.[i] ?? 0 };
}

/** Bieżący typ dnia i godzina we Wrocławiu — domyślne ustawienie warstwy. */
export function currentTransitTime(now = new Date()): TransitTime {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', weekday: 'short', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  return { day: weekday === 'Sat' ? 1 : weekday === 'Sun' ? 2 : 0, hour };
}
