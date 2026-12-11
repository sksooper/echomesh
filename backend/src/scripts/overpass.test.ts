import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildQuery, overpassErrorText, parseBBox, splitBBox } from './overpass';

describe('OSM_BBOX', () => {
  it('parsuje poprawny zapis ze spacjami', () => {
    assert.deepEqual(parseBBox('51.06, 16.99, 51.13, 17.10'), { south: 51.06, west: 16.99, north: 51.13, east: 17.1 });
  });

  it('odrzuca zły format i niepoprawny zakres', () => {
    for (const bad of ['1,2,3', 'a,b,c,d', '51,17,50,18', '51,17,52,16', '95,0,96,1']) {
      assert.throws(() => parseBBox(bad), Error, `powinno odrzucić: ${bad}`);
    }
  });
});

describe('zapytanie Overpass', () => {
  const query = buildQuery(parseBBox('51.06,16.99,51.13,17.10'));

  it('prosi o JSON z geometrią i zawiera obszar', () => {
    assert.ok(query.startsWith('[out:json]'));
    assert.ok(query.includes('(51.06,16.99,51.13,17.1)'));
    assert.ok(query.trim().endsWith('out geom;'));
  });

  it('obejmuje drogi dla pieszych i wszystkie drogi rowerowe, pomija autostrady', () => {
    assert.ok(query.includes('footway'));
    assert.ok(!query.includes('motorway'));
    assert.ok(query.includes('way["highway"="cycleway"]'));
  });

  it('pomija drobne drogi: dojazdy (service), drogi polne (track), osobne chodniki i przejścia', () => {
    const highways = /\^\(([^)]*)\)\$/.exec(query)![1].split('|');
    assert.ok(!highways.includes('service') && !highways.includes('track'));
    assert.ok(highways.includes('residential') && highways.includes('path'));
    assert.ok(query.includes('["footway"!~"^(sidewalk|crossing)$"]'));
  });
});

describe('kafelki obszaru', () => {
  it('mały obszar = jeden lub dwa kafelki', () => {
    assert.equal(splitBBox(parseBBox('51.065,16.995,51.135,17.105')).length, 2); // 0.11° długości > 0.1°
    assert.equal(splitBBox(parseBBox('51.10,17.00,51.15,17.05')).length, 1);
  });

  it('całe miasto: siatka bez dziur, kafelki nie większe niż 0.1°', () => {
    const bbox = parseBBox('51.04,16.80,51.21,17.18');
    const tiles = splitBBox(bbox);
    assert.equal(tiles.length, 2 * 4);
    for (const t of tiles) assert.ok(t.north - t.south <= 0.1 + 1e-9 && t.east - t.west <= 0.1 + 1e-9);
    // pole kafelków = pole obszaru
    const area = (b: typeof bbox) => (b.north - b.south) * (b.east - b.west);
    assert.ok(Math.abs(tiles.reduce((s, t) => s + area(t), 0) - area(bbox)) < 1e-12);
    assert.equal(Math.min(...tiles.map((t) => t.south)), bbox.south);
    assert.ok(Math.abs(Math.max(...tiles.map((t) => t.east)) - bbox.east) < 1e-12);
  });
});

describe('błędy Overpass', () => {
  it('wyciąga komunikat z odpowiedzi XML zamiast JSON', () => {
    const xml = '<?xml version="1.0"?><osm><remark> runtime error: Query timed out in "query" at line 3 </remark></osm>';
    assert.equal(overpassErrorText(xml), 'runtime error: Query timed out in "query" at line 3');
    const html = '<html><body><p><strong style="color:#FF0000">Error</strong>: rate_limited: too many requests</p></body></html>';
    assert.equal(overpassErrorText(html), 'rate_limited: too many requests');
  });
});
