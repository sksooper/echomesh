/**
 * Ograniczenie prób odgadywania hasła: po `maxFailures` nieudanych logowaniach na dany e-mail w oknie `windowMs`
 * kolejne próby są blokowane do czasu, aż najstarsza porażka "wypadnie" z okna. Udane logowanie zeruje licznik.
 * Dane trzymamy w pamięci procesu (wystarczy dla jednej instancji backendu; przy kilku instancjach trzeba by użyć Redis).
 */
export class LoginThrottle {
  private failures = new Map<string, number[]>();

  constructor(
    private maxFailures = 10,
    private windowMs = 15 * 60_000,
  ) {}

  /** Ile sekund trzeba poczekać; 0 = można próbować. */
  retryAfterSeconds(key: string, now = Date.now()): number {
    const recent = this.recent(key, now);
    if (recent.length < this.maxFailures) return 0;
    return Math.ceil((recent[0] + this.windowMs - now) / 1000);
  }

  recordFailure(key: string, now = Date.now()): void {
    this.failures.set(key, [...this.recent(key, now), now]);
    if (this.failures.size > 10_000) this.sweep(now); // ochrona przed rozrostem pamięci przy skanowaniu wielu adresów
  }

  reset(key: string): void {
    this.failures.delete(key);
  }

  private recent(key: string, now: number): number[] {
    return (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
  }

  private sweep(now: number): void {
    for (const key of this.failures.keys()) {
      if (this.recent(key, now).length === 0) this.failures.delete(key);
    }
  }
}
