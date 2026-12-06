/*
 * Testy integracyjne: czujniki, pomiary (publiczny endpoint symulatora) i alerty.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { api, demoTokens } from './http';

describe('Czujniki, pomiary i alerty', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  before(async () => {
    t = await demoTokens();
  });

  // Czujnik 5 jest wyłączany w jednym z testów — po testach zawsze przywracamy go do pracy
  after(async () => {
    await api('PATCH', '/sensors/5/status', { token: t.admin, body: { status: 'active' } });
  });

  it('GET /sensors: lista czujników demonstracyjnych z ostatnim odczytem', async () => {
    const res = await api('GET', '/sensors', { token: t.resident });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.ok(res.body.length >= 5, `oczekiwano co najmniej 5 czujników, jest ${res.body.length}`);
    const s = res.body[0];
    for (const key of ['id', 'name', 'lat', 'lng', 'status']) assert.ok(key in s, `brak pola ${key}`);
  });

  it('POST /measurements jest publiczny (symulator bez konta) i zapisuje pomiar', async () => {
    const res = await api('POST', '/measurements', { body: { sensorId: 1, dbLevel: 61.5 } });
    assert.equal(res.status, 201);
    assert.equal(res.body.sensorId, 1);
    assert.equal(res.body.dbLevel, 61.5);

    const history = await api('GET', '/measurements?sensorId=1&hours=1', { token: t.resident });
    assert.equal(history.status, 200);
    assert.ok(history.body.length >= 1, 'pomiar nie pojawił się w historii');
  });

  it('błędne pomiary: poza zakresem / brak pola -> 400, nieznany czujnik -> 404', async () => {
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 1, dbLevel: 500 } })).status, 400);
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 1 } })).status, 400);
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 1, dbLevel: 'głośno' } })).status, 400);
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 99999, dbLevel: 60 } })).status, 404);
  });

  it('pomiar powyżej progu 75 dB tworzy alert widoczny w strumieniu', async () => {
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 2, dbLevel: 92 } })).status, 201);
    // cooldown (60 s) może zablokować NOWY alert, jeśli test uruchomiono przed chwilą — ale jakiś alert z ostatniej godziny musi być
    const res = await api('GET', '/alerts?sensorId=2&hours=1', { token: t.resident });
    assert.equal(res.status, 200);
    const alert = res.body.find((a: { source: string; level: number }) => a.source === 'measurement' && a.level >= 75);
    assert.ok(alert, 'brak alertu dla czujnika 2');
  });

  it('opis alertu przychodzi w języku z nagłówka Accept-Language', async () => {
    const en = await api('GET', '/alerts?sensorId=2&hours=1', { token: t.resident, lang: 'en' });
    const uk = await api('GET', '/alerts?sensorId=2&hours=1', { token: t.resident, lang: 'uk' });
    const pl = await api('GET', '/alerts?sensorId=2&hours=1', { token: t.resident });
    assert.match(en.body[0].description, /^Threshold of \d+ dB exceeded: /);
    assert.match(uk.body[0].description, /^Перевищено поріг \d+ dB: /);
    assert.match(pl.body[0].description, /^Przekroczono próg \d+ dB: /); // bez nagłówka = polski
  });

  it('filtry strumienia alertów są walidowane (hours > 168 -> 400)', async () => {
    assert.equal((await api('GET', '/alerts?hours=1000', { token: t.resident })).status, 400);
    assert.equal((await api('GET', '/alerts?source=cokolwiek', { token: t.resident })).status, 400);
  });

  it('status czujnika: tylko administrator; wyłączony czujnik nie przyjmuje pomiarów (409)', async () => {
    const forbidden = await api('PATCH', '/sensors/5/status', { token: t.analyst, body: { status: 'inactive' } });
    assert.equal(forbidden.status, 403);

    const off = await api('PATCH', '/sensors/5/status', { token: t.admin, body: { status: 'inactive' } });
    assert.equal(off.status, 200);
    assert.equal(off.body.status, 'inactive');
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 5, dbLevel: 60 } })).status, 409);

    const on = await api('PATCH', '/sensors/5/status', { token: t.admin, body: { status: 'active' } });
    assert.equal(on.body.status, 'active');
    assert.equal((await api('POST', '/measurements', { body: { sensorId: 5, dbLevel: 60 } })).status, 201);

    const invalid = await api('PATCH', '/sensors/5/status', { token: t.admin, body: { status: 'zepsuty' } });
    assert.equal(invalid.status, 400);
  });
});
