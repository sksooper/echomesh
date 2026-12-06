import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeReport } from './analysis';
import { buildReply } from './reply';

const NOW = new Date('2026-11-22T20:30:00Z'); // 21:30 we Wrocławiu
const EVENT = {
  id: 1,
  title: 'Koncert na Rynku',
  startTime: new Date('2026-11-22T17:00:00Z'),
  endTime: new Date('2026-11-22T21:00:00Z'),
  lat: 51.11,
  lng: 17.03,
  radiusM: 300,
  active: true,
};

describe('odpowiedź chatbota w języku użytkownika', () => {
  const noise = analyzeReport('Głośna muzyka z imprezy', NOW);

  it('incydent: PL / EN / UA', () => {
    const v = { status: 'incident' as const, event: null, matchedBy: null };
    assert.match(buildReply(noise, v, 'pl'), /^Dziękuję!/);
    assert.match(buildReply(noise, v, 'en'), /^Thank you!/);
    assert.match(buildReply(noise, v, 'uk'), /^Дякую!/);
  });

  it('wydarzenie zaplanowane: nazwa i godziny wydarzenia w tekście (strefa Europe/Warsaw)', () => {
    const v = { status: 'planned' as const, event: EVENT, matchedBy: 'location' as const };
    const en = buildReply(noise, v, 'en');
    assert.ok(en.includes('„Koncert na Rynku”') || en.includes('Koncert na Rynku'));
    assert.ok(en.includes('18:00') && en.includes('22:00'), en);
    assert.ok(buildReply(noise, v, 'pl').startsWith('W pobliżu trwa wydarzenie „Koncert na Rynku”'));
  });

  it('brak opisu hałasu: prośba o doprecyzowanie w wybranym języku', () => {
    const unclear = analyzeReport('Dzień dobry, jak się macie?', NOW);
    const v = { status: 'needs_info' as const, event: null, matchedBy: null };
    assert.match(buildReply(unclear, v, 'en'), /^I'm not sure/);
  });
});
