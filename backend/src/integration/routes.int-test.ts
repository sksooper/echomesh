/*
 * Testy integracyjne tras (pieszo i rowerem): prawdziwe zapytania pgRouting (pgr_dijkstra) i model hałasu w SQL.
 * Wymagają sieci dróg: lokalnie z `npm run import:osm`, w CI ze sztucznej siatki (`npm run seed:test-roads`).
 * Punkty A i B leżą w centrum Wrocławia, więc działają na obu wariantach danych.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, demoTokens } from './http';

const A = { lat: 51.1045, lng: 17.0262 };
const B = { lat: 51.1115, lng: 17.0398 };

describe('Trasy piesze i ciche', () => {
  let token: string;
  before(async () => {
    token = (await demoTokens()).resident;
    // głośny odczyt przy Rynku (między A i B), żeby model hałasu miał co omijać
    await api('POST', '/measurements', { body: { sensorId: 1, dbLevel: 88 } });
  });

  it('POST /routes/walk: najkrótsza trasa zaczyna się w A i kończy w B', async () => {
    const res = await api('POST', '/routes/walk', { token, body: { from: A, to: B } });
    assert.equal(res.status, 200, res.text);
    const { coordinates, distanceM, durationMin } = res.body;
    assert.ok(coordinates.length >= 3, 'trasa powinna przechodzić przez wierzchołki grafu');
    assert.deepEqual(coordinates[0], [A.lat, A.lng]);
    assert.deepEqual(coordinates[coordinates.length - 1], [B.lat, B.lng]);
    // trasa nie może być krótsza niż odległość w linii prostej (~1,2 km)
    assert.ok(distanceM > 1100, `dystans ${distanceM} m jest podejrzanie krótki`);
    assert.ok(durationMin >= 1);
  });

  it('POST /routes/quiet bez limitu objazdu: pełna wrażliwość, cicha trasa nie krótsza niż najkrótsza', async () => {
    const res = await api('POST', '/routes/quiet', { token, body: { from: A, to: B, sensitivity: 'high', maxDetour: null } });
    assert.equal(res.status, 200, res.text);
    const r = res.body;
    assert.equal(r.mode, 'walk');
    assert.equal(r.maxDetour, null);
    assert.equal(r.detourLimited, false);
    assert.equal(r.sensitivityUsed, 6); // wrażliwość "high" = 6 (routes/quiet.ts)
    assert.ok(r.quiet.distanceM >= r.direct.distanceM - 1, 'najkrótsza trasa musi być najkrótsza');
    for (const leg of [r.quiet, r.direct]) {
      assert.equal(typeof leg.avgDb, 'number');
      assert.ok(leg.maxDb >= leg.avgDb);
    }
  });

  it('bez maxDetour obowiązuje domyślny limit +50%', async () => {
    const res = await api('POST', '/routes/quiet', { token, body: { from: A, to: B } });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.maxDetour, 0.5);
    assert.equal(res.body.sensitivity, 'medium');
    assert.ok(res.body.quiet.distanceM <= res.body.direct.distanceM * 1.5 + 1, 'limit objazdu przekroczony');
  });

  it('rowerem: tryb "bike" i krótszy czas niż pieszo (15 km/h zamiast 5 km/h)', async () => {
    const body = { from: A, to: B, sensitivity: 'low', maxDetour: null };
    const walk = await api('POST', '/routes/quiet', { token, body: { ...body, mode: 'walk' } });
    const bike = await api('POST', '/routes/quiet', { token, body: { ...body, mode: 'bike' } });
    assert.equal(bike.status, 200, bike.text);
    assert.equal(bike.body.mode, 'bike');
    assert.ok(bike.body.direct.coordinates.length >= 3);
    assert.ok(bike.body.direct.durationMin < walk.body.direct.durationMin, 'rowerem powinno być szybciej');
  });

  it('błędy: punkt daleko od dróg -> 400, nieznany tryb lub brak punktu -> 400, bez tokenu -> 401', async () => {
    const warsaw = { lat: 52.23, lng: 21.01 };
    assert.equal((await api('POST', '/routes/walk', { token, body: { from: warsaw, to: B } })).status, 400);
    assert.equal((await api('POST', '/routes/quiet', { token, body: { from: A, to: B, mode: 'car' } })).status, 400);
    assert.equal((await api('POST', '/routes/quiet', { token, body: { from: A } })).status, 400);
    assert.equal((await api('POST', '/routes/walk', { body: { from: A, to: B } })).status, 401);
  });
});
