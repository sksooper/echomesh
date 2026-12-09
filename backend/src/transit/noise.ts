/*
 * Uproszczony model hałasu komunikacji miejskiej (tylko tramwaje i autobusy, bez samochodów).
 * Każdy przejazd pojazdu to "porcja" energii akustycznej opisana poziomem SEL (Sound Exposure Level) — poziomem,
 * który w 1 sekundę zawierałby całą energię przejazdu. Poziom równoważny z godziny (LAeq,1h) to suma energii
 * wszystkich przejazdów rozłożona na 3600 s:
 *
 *   LAeq,1h = 10·log10( (n_tram·10^(SEL_tram/10) + n_bus·10^(SEL_bus/10)) / 3600 )
 *
 * SEL w odległości ok. 10 m od toru / pasa ruchu przy ok. 40–50 km/h (typowe wartości z pomiarów przejazdów):
 * tramwaj ok. 84 dB, autobus ok. 80 dB. To szacunek do porównywania ulic i godzin, a nie pomiar.
 * Ten sam wzór jest na froncie (frontend/src/lib/transit-noise.ts).
 */
export const SEL_TRAM_DB = 84;
export const SEL_BUS_DB = 80;

/** LAeq,1h (dB) z liczby przejazdów tramwajów i autobusów w godzinie; brak przejazdów -> null. */
export function transitLeq(trams: number, buses: number): number | null {
  const energy = trams * 10 ** (SEL_TRAM_DB / 10) + buses * 10 ** (SEL_BUS_DB / 10);
  if (energy <= 0) return null;
  return Math.round(10 * Math.log10(energy / 3600) * 10) / 10;
}
