/*
 * Minimalny czytnik archiwów ZIP (bez zależności): GTFS to zwykły ZIP z plikami CSV.
 * Obsługuje pliki zapisane bez kompresji (metoda 0) i skompresowane algorytmem Deflate (metoda 8) — tak pakują
 * GTFS wszystkie popularne narzędzia. Nie obsługuje ZIP64 (archiwa > 4 GB) ani szyfrowania.
 */
import { inflateRawSync } from 'node:zlib';

const EOCD_SIG = 0x06054b50; // koniec katalogu centralnego
const CENTRAL_SIG = 0x02014b50; // wpis katalogu centralnego
const LOCAL_SIG = 0x04034b50; // nagłówek lokalny pliku

/** Zwraca zawartość wybranych plików archiwum (po nazwie, bez katalogów). Brakujące pliki są pomijane. */
export function readZip(zip: Buffer, wanted?: string[]): Map<string, Buffer> {
  // rekord końca katalogu centralnego jest na końcu pliku (przed nim może być komentarz do 64 KB)
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('To nie jest archiwum ZIP');

  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16); // początek katalogu centralnego
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== CENTRAL_SIG) throw new Error('Uszkodzony katalog ZIP');
    const method = zip.readUInt16LE(p + 10);
    const compressed = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const localOffset = zip.readUInt32LE(p + 42);
    const fullName = zip.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    const name = fullName.split('/').pop() ?? fullName; // GTFS bywa spakowany w podkatalogu
    if (!name || (wanted && !wanted.includes(name))) continue;

    if (zip.readUInt32LE(localOffset) !== LOCAL_SIG) throw new Error(`Uszkodzony nagłówek pliku ${name}`);
    // długości nazwy i pola dodatkowego w nagłówku lokalnym mogą się różnić od tych w katalogu centralnym
    const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const data = zip.subarray(start, start + compressed);
    if (method === 0) files.set(name, Buffer.from(data));
    else if (method === 8) files.set(name, inflateRawSync(data));
    else throw new Error(`Nieobsługiwana metoda kompresji ${method} (${name})`);
  }
  return files;
}
