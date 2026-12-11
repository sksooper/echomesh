/*
 * Pamięć podręczna kafelków Overpass na dysku. Gdy import całego miasta przerwie się na którymś kafelku
 * (przeciążony serwer, limit zapytań), ponowne uruchomienie bierze gotowe kafelki z dysku i pobiera z sieci
 * tylko brakujące. Po udanym imporcie pamięć jest czyszczona, więc następny import pobiera świeże dane z OSM.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { OverpassWay } from './overpass';

export interface TileCache {
  read(key: string): Promise<OverpassWay[] | null>;
  write(key: string, ways: OverpassWay[]): Promise<void>;
  clear(): Promise<void>;
}

/** Domyślne miejsce: katalog tymczasowy kontenera — przetrwa kolejne próby, znika przy jego odtworzeniu. */
export const DEFAULT_CACHE_DIR = join(tmpdir(), 'echomesh-osm');

/**
 * Klucz kafelka = skrót treści zapytania. Zapytanie zawiera granice kafelka i filtry dróg, więc po zmianie
 * OSM_BBOX albo listy importowanych dróg stare kafelki po prostu przestają pasować.
 */
export const tileKey = (query: string) => createHash('sha256').update(query).digest('hex').slice(0, 24);

export function fileTileCache(dir = DEFAULT_CACHE_DIR): TileCache {
  const file = (key: string) => join(dir, `${key}.json`);
  return {
    async read(key) {
      try {
        const data: unknown = JSON.parse(await readFile(file(key), 'utf8'));
        return Array.isArray(data) ? (data as OverpassWay[]) : null;
      } catch {
        return null; // brak pliku albo uszkodzony — pobierzemy kafelek jeszcze raz
      }
    },
    async write(key, ways) {
      await mkdir(dir, { recursive: true });
      // najpierw plik tymczasowy, potem zmiana nazwy: przerwany zapis nie zostawi „połowy kafelka”
      const tmp = `${file(key)}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(ways));
      await rename(tmp, file(key));
    },
    async clear() {
      await rm(dir, { recursive: true, force: true });
    },
  };
}
