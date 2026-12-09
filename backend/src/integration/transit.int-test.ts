/*
 * Testy integracyjne: komunikacja miejska z GTFS — przystanki, najbliższe odjazdy z hałasem przy przystanku
 * i odcinki tras z liczbą przejazdów (warstwa "Hałas komunikacji").
 * W CI rozkład pochodzi z seed:test-transit (tramwaj co 10 min przez całą dobę), lokalnie — z import:gtfs.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, demoTokens } from './http';

interface Stop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

describe('Komunikacja miejska (GTFS)', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  let stops: Stop[];
  before(async () => {
    t = await demoTokens();
    const res = await api('GET', '/transit/stops', { token: t.resident });
    assert.equal(res.status, 200);
    stops = res.body;
  });

  it('przystanki: lista z położeniem; bez logowania 401', async () => {
    assert.ok(stops.length >= 3, 'brak rozkładu — uruchom seed:test-transit albo import:gtfs');
    for (const s of stops.slice(0, 20)) {
      assert.ok(s.id && s.name);
      assert.ok(Math.abs(s.lat - 51.1) < 0.5 && Math.abs(s.lng - 17.0) < 0.6, `przystanek poza Wrocławiem: ${s.name}`);
    }
    assert.equal((await api('GET', '/transit/stops')).status, 401);
  });

  it('odjazdy: posortowane, w przyszłości, z hałasem przy przystanku i informacją o rozkładzie', async () => {
    // testowy rozkład ma kursy przez całą dobę; z prawdziwym rozkładem nocą lista może być pusta
    const stop = stops.find((s) => s.id === 'test-1') ?? stops[0];
    const res = await api('GET', `/transit/stops/${encodeURIComponent(stop.id)}/departures`, { token: t.resident });
    assert.equal(res.status, 200);
    assert.equal(res.body.stop.id, stop.id);
    const deps: { route: string; time: string; inMin: number }[] = res.body.departures;
    if (stop.id === 'test-1') {
      assert.ok(deps.length > 0, 'brak odjazdów z testowego przystanku');
      assert.equal(deps[0].route, '0T');
    }
    for (const d of deps) assert.match(d.time, /^\d{2}:\d{2}$/);
    assert.deepEqual(deps.map((d) => d.inMin), [...deps.map((d) => d.inMin)].sort((a, b) => a - b));
    assert.ok(deps.every((d) => d.inMin >= 0 && d.inMin < 180));
    assert.ok('transitDb' in res.body.noise && 'sensor' in res.body.noise);
    assert.ok(res.body.feed && typeof res.body.feed.expired === 'boolean');
    if (stop.id === 'test-1') assert.ok(res.body.noise.transitDb > 40, 'brak hałasu komunikacji przy testowym przystanku');
  });

  it('nieistniejący przystanek -> 404', async () => {
    assert.equal((await api('GET', '/transit/stops/nie-ma-takiego/departures', { token: t.resident })).status, 404);
  });

  it('odcinki: przebieg i liczba przejazdów dla 3 typów dni × 24 godzin', async () => {
    const res = await api('GET', '/transit/segments', { token: t.resident });
    assert.equal(res.status, 200);
    const segments: { coords: [number, number][]; tram: number[] | null; bus: number[] | null }[] = res.body.segments;
    assert.ok(segments.length >= 2);
    for (const s of segments.slice(0, 50)) {
      assert.ok(s.coords.length >= 2);
      assert.ok(s.tram !== null || s.bus !== null, 'odcinek bez żadnych przejazdów');
      for (const counts of [s.tram, s.bus]) if (counts) assert.equal(counts.length, 72);
    }
    const total = segments.reduce((sum, s) => sum + (s.tram ?? []).reduce((a, b) => a + b, 0), 0);
    assert.ok(total > 0, 'brak przejazdów tramwajów');
  });
});
