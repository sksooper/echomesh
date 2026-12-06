/*
 * Testy integracyjne analityki: KPI, średnie godzinowe i eksport CSV (zapytania agregujące na prawdziwej bazie).
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, demoTokens } from './http';

describe('Analityka', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  before(async () => {
    t = await demoTokens();
    await api('POST', '/measurements', { body: { sensorId: 3, dbLevel: 64 } }); // świeży odczyt do statystyk
  });

  it('GET /stats/kpi: komplet wskaźników', async () => {
    const res = await api('GET', '/stats/kpi?hours=24', { token: t.analyst });
    assert.equal(res.status, 200);
    for (const key of ['avgDb', 'sensorsOnline', 'sensorsTotal', 'anomalies', 'peakHour']) {
      assert.ok(key in res.body, `brak pola ${key}`);
    }
    assert.ok(res.body.sensorsTotal >= 5);
    assert.ok(res.body.sensorsOnline >= 1, 'co najmniej czujnik 3 ma świeży odczyt');
  });

  it('GET /stats/hourly: szereg godzinowy, także dla jednego czujnika', async () => {
    const all = await api('GET', '/stats/hourly?hours=24', { token: t.analyst });
    assert.equal(all.status, 200);
    assert.ok(all.body.length >= 1);
    const one = await api('GET', '/stats/hourly?hours=24&sensorId=3', { token: t.analyst });
    assert.equal(one.status, 200);
    assert.ok(one.body.every((r: { sensorId: number }) => r.sensorId === 3), 'filtr sensorId nie działa');
  });

  it('GET /stats/export: CSV z nagłówkiem po polsku, średnik jako separator', async () => {
    const res = await api('GET', '/stats/export?hours=24', { token: t.analyst });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/csv/);
    const header = res.text.replace(/^﻿/, '').split(/\r?\n/)[0]; // BOM na początku (dla Excela)
    assert.ok(header.startsWith('Godzina (UTC);Czujnik;'), `nieoczekiwany nagłówek: ${header}`);
  });

  it('nagłówki CSV w języku z Accept-Language', async () => {
    const res = await api('GET', '/stats/export?hours=24', { token: t.analyst, lang: 'en' });
    const header = res.text.replace(/^\uFEFF/, '').split(/\r?\n/)[0];
    assert.ok(header.startsWith('Hour (UTC);Sensor;'), `nieoczekiwany nagłówek: ${header}`);
  });

  it('zakres godzin jest walidowany -> 400', async () => {
    assert.equal((await api('GET', '/stats/kpi?hours=0', { token: t.analyst })).status, 400);
  });
});
