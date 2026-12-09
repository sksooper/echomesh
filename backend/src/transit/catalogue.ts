/*
 * Wybór aktualnego rozkładu jazdy z API otwartych danych Wrocławia.
 * Zbiór GTFS (nr 6) zwraca tylko listę identyfikatorów plików: {"id":6,"active":true,"pliki":[170,168,…]}.
 * Miasto publikuje nowe archiwum co tydzień, często z wyprzedzeniem (ważne od przyszłego poniedziałku),
 * więc najnowszy plik nie zawsze obowiązuje dzisiaj — o wyborze decydują daty zapisane w samym archiwum.
 */

/** Zbiór "Rozkład jazdy transportu publicznego (GTFS)" w API open-data.cui.wroclaw.pl */
export const CATALOGUE_URL = 'https://api.open-data.cui.wroclaw.pl/od2/6/';
/** Pobranie pliku o danym identyfikatorze. */
export const fileUrl = (id: number) => `https://open-data.cui.wroclaw.pl/hdb/download/${id}/`;

/** Identyfikatory plików ze zbioru, od najnowszego (największego). */
export function catalogueFileIds(payload: unknown): number[] {
  const list = (payload as { pliki?: unknown } | null)?.pliki;
  if (!Array.isArray(list)) throw new Error('Nieoczekiwana odpowiedź API (brak listy "pliki")');
  const ids = list.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)].sort((a, b) => b - a);
}

export interface FeedCandidate {
  id: number;
  validFrom: string | null;
  validTo: string | null;
}

/** Czy rozkład obowiązuje w danym dniu (YYYY-MM-DD). */
export const inForce = (c: { validFrom: string | null; validTo: string | null }, day: string) =>
  c.validFrom !== null && c.validFrom <= day && (c.validTo === null || day <= c.validTo);

/**
 * Najlepsze archiwum na dzisiaj: obowiązujące (przy kilku — to, które zaczęło obowiązywać najpóźniej);
 * gdy żadne nie obowiązuje — ostatnie, które już się zaczęło; gdy wszystkie są przyszłe — najwcześniejsze.
 */
export function pickFeed(candidates: FeedCandidate[], today: string): FeedCandidate | null {
  const dated = candidates.filter((c) => c.validFrom !== null);
  const latestStart = (list: FeedCandidate[]) => [...list].sort((a, b) => (b.validFrom! < a.validFrom! ? -1 : 1))[0] ?? null;
  return (
    latestStart(dated.filter((c) => inForce(c, today))) ??
    latestStart(dated.filter((c) => c.validFrom! <= today)) ??
    [...dated].sort((a, b) => (a.validFrom! < b.validFrom! ? -1 : 1))[0] ??
    null
  );
}
