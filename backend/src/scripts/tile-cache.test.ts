import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { buildQuery, fetchWays, OverpassWay, parseBBox, splitBBox } from './overpass';
import { fileTileCache, tileKey } from './tile-cache';

const way = (id: number): OverpassWay => ({
  type: 'way',
  id,
  nodes: [id * 10, id * 10 + 1],
  geometry: [
    { lat: 51.1, lon: 17.0 },
    { lat: 51.1001, lon: 17.0001 },
  ],
  tags: { highway: 'footway' },
});

// obszar 0,05° × 0,2° → dokładnie 2 kafelki
const BBOX = parseBBox('51.10,16.90,51.15,17.10');
const quiet = () => undefined;

let dir: string;
const realFetch = globalThis.fetch;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tile-cache-test-'));
});

afterEach(async () => {
  globalThis.fetch = realFetch;
  await rm(dir, { recursive: true, force: true });
});

/** Podstawiony fetch: liczy zapytania i zwraca podane drogi jako odpowiedź Overpass. */
function stubFetch(answer: OverpassWay[]) {
  const calls: string[] = [];
  globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
    calls.push(String(init?.body));
    return new Response(JSON.stringify({ elements: answer }), { status: 200 });
  }) as typeof fetch;
  return calls;
}

describe('pamięć podręczna kafelków', () => {
  it('zapisuje i odczytuje kafelek, brak pliku = null', async () => {
    const cache = fileTileCache(dir);
    assert.equal(await cache.read('abc'), null);
    await cache.write('abc', [way(1), way(2)]);
    assert.deepEqual(await cache.read('abc'), [way(1), way(2)]);
    assert.deepEqual(await readdir(dir), ['abc.json']); // bez plików tymczasowych
  });

  it('uszkodzony plik traktuje jak brak kafelka', async () => {
    const cache = fileTileCache(dir);
    await writeFile(join(dir, 'zly.json'), '{"elements": [');
    assert.equal(await cache.read('zly'), null);
  });

  it('clear() usuwa cały katalog', async () => {
    const cache = fileTileCache(dir);
    await cache.write('a', [way(1)]);
    await cache.clear();
    await assert.rejects(readdir(dir));
  });

  it('klucz zależy od zapytania (granic kafelka i filtrów)', () => {
    const [a, b] = splitBBox(BBOX);
    assert.equal(tileKey(buildQuery(a)), tileKey(buildQuery(a)));
    assert.notEqual(tileKey(buildQuery(a)), tileKey(buildQuery(b)));
  });
});

describe('import z wznowieniem', () => {
  it('pobiera z sieci tylko brakujące kafelki i od razu je zapisuje', async () => {
    const cache = fileTileCache(dir);
    const [first, second] = splitBBox(BBOX);
    await cache.write(tileKey(buildQuery(first)), [way(1), way(2)]); // kafelek 1 gotowy z poprzedniej próby

    const calls = stubFetch([way(2), way(3)]); // droga 2 leży na granicy kafelków
    const ways = await fetchWays(BBOX, ['https://overpass.test/api/interpreter'], quiet, cache);

    assert.equal(calls.length, 1, 'tylko jeden kafelek z sieci');
    assert.deepEqual(ways.map((w) => w.id).sort(), [1, 2, 3], 'bez duplikatów z granicy');
    assert.deepEqual(await cache.read(tileKey(buildQuery(second))), [way(2), way(3)]);
  });

  it('gdy wszystkie kafelki są gotowe, nie łączy się z Overpass', async () => {
    const cache = fileTileCache(dir);
    for (const [i, tile] of splitBBox(BBOX).entries()) await cache.write(tileKey(buildQuery(tile)), [way(i + 1)]);

    const calls = stubFetch([]);
    const ways = await fetchWays(BBOX, ['https://overpass.test/api/interpreter'], quiet, cache);

    assert.equal(calls.length, 0);
    assert.deepEqual(ways.map((w) => w.id).sort(), [1, 2]);
  });
});
