import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isNight, pickEntries, recommendedMeasures, rulesSteps, ScoredEntry, toTsQuery } from './plan';

const entry = (id: string, horizon: ScoredEntry['horizon'], score: number, measure: ScoredEntry['measure'] = null): ScoredEntry => ({
  id, horizon, score, measure, source: 'src', title: id, text: `text ${id}`,
});

describe('plan ochrony — funkcje pomocnicze', () => {
  it('cisza nocna 22–6 czasu wrocławskiego', () => {
    assert.equal(isNight(new Date('2026-12-06T21:30:00Z')), true); // 22:30 (CET)
    assert.equal(isNight(new Date('2026-12-06T04:30:00Z')), true); // 5:30
    assert.equal(isNight(new Date('2026-12-06T05:00:00Z')), false); // 6:00
    assert.equal(isNight(new Date('2026-07-06T19:30:00Z')), false); // 21:30 (CEST)
  });

  it('zapytanie pełnotekstowe z treści: rdzenie słów z prefiksem, bez krótkich słów', () => {
    assert.equal(toTsQuery('Głośna muzyka od sąsiada!'), 'głośn:* | muzyk:* | sąsia:*');
    assert.equal(toTsQuery('a b ok'), null);
    assert.equal(toTsQuery('muzyka muzyki'), 'muzyk:*');
  });

  it('wybiera najlepsze wpisy z limitem na horyzont i porządkuje teraz -> noc -> powtarza się', () => {
    const ranked = [
      entry('r1', 'recurring', 9),
      entry('n1', 'now', 8),
      entry('n2', 'now', 7),
      entry('n3', 'now', 6),
      entry('t1', 'tonight', 5),
      entry('bad', 'tonight', -4),
    ];
    assert.deepEqual(pickEntries(ranked).map((e) => e.id), ['n1', 'n2', 't1', 'r1']);
  });

  it('plan z reguł: każdy wpis to krok ze źródłem; polecone środki bez powtórzeń', () => {
    const entries = [entry('a', 'now', 3, 'window'), entry('b', 'tonight', 2, 'earplugs'), entry('c', 'now', 1, 'window')];
    assert.deepEqual(rulesSteps(entries)[0], { horizon: 'now', text: 'text a', sources: ['a'] });
    assert.deepEqual(recommendedMeasures(entries), ['window', 'earplugs']);
  });
});
