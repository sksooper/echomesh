import 'reflect-metadata';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QuietRouteDto, WalkRouteDto } from './routes.dto';

// Zamiana zwykłego obiektu JSON na instancję DTO i uruchomienie walidatorów (tak jak robi to ValidationPipe)
const errorsFor = <T extends object>(cls: new () => T, body: unknown) => validate(plainToInstance(cls, body) as object);
const point = { lat: 51.11, lng: 17.03 };

describe('WalkRouteDto', () => {
  it('poprawne ciało żądania przechodzi walidację', async () => {
    assert.equal((await errorsFor(WalkRouteDto, { from: point, to: point })).length, 0);
  });

  it('brak pola from lub to jest błędem', async () => {
    assert.ok((await errorsFor(WalkRouteDto, { from: point })).length > 0);
    assert.ok((await errorsFor(WalkRouteDto, { to: point })).length > 0);
    assert.ok((await errorsFor(WalkRouteDto, {})).length > 0);
  });

  it('współrzędne spoza zakresu lub niebędące liczbami są błędem', async () => {
    assert.ok((await errorsFor(WalkRouteDto, { from: { lat: 999, lng: 17 }, to: point })).length > 0);
    assert.ok((await errorsFor(WalkRouteDto, { from: { lat: 'x', lng: 17 }, to: point })).length > 0);
  });
});

describe('QuietRouteDto', () => {
  it('wystarczą from i to — reszta ma wartości domyślne', async () => {
    assert.equal((await errorsFor(QuietRouteDto, { from: point, to: point })).length, 0);
  });

  it('pełne poprawne żądanie przechodzi, także maxDetour = null (bez limitu)', async () => {
    const body = { mode: 'walk', from: point, to: point, sensitivity: 'high', maxDetour: null };
    assert.equal((await errorsFor(QuietRouteDto, body)).length, 0);
  });

  it('brak from lub to jest błędem', async () => {
    assert.ok((await errorsFor(QuietRouteDto, { from: point })).length > 0);
    assert.ok((await errorsFor(QuietRouteDto, {})).length > 0);
  });

  it('tryb rowerowy jest dozwolony', async () => {
    assert.equal((await errorsFor(QuietRouteDto, { from: point, to: point, mode: 'bike' })).length, 0);
  });

  it('nieznany tryb, wrażliwość lub limit spoza zakresu są błędem', async () => {
    assert.ok((await errorsFor(QuietRouteDto, { from: point, to: point, mode: 'car' })).length > 0);
    assert.ok((await errorsFor(QuietRouteDto, { from: point, to: point, sensitivity: 'extreme' })).length > 0);
    assert.ok((await errorsFor(QuietRouteDto, { from: point, to: point, maxDetour: -1 })).length > 0);
    assert.ok((await errorsFor(QuietRouteDto, { from: point, to: point, maxDetour: 99 })).length > 0);
  });
});
