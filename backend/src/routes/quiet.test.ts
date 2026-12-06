import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chooseQuietRoute, edgeCostSql, SENSITIVITY, sensitivityLadder, withinDetour } from './quiet';

describe('koszt krawędzi (SQL)', () => {
  it('zawiera koszt bazowy, wrażliwość i tło 50 dB', () => {
    const sql = edgeCostSql(2.5);
    assert.ok(sql.includes('cost * (1 + 2.5'));
    assert.ok(sql.includes('GREATEST(db - 50, 0)'));
  });

  it('wrażliwość 0 daje sam koszt bazowy (najkrótsza trasa)', () => {
    assert.equal(edgeCostSql(0), 'cost');
    assert.equal(edgeCostSql(0, 'reverse_cost'), 'reverse_cost');
  });

  it('zakaz przejazdu (−1, np. rowerem pod prąd) zostaje zakazem także z karą za hałas', () => {
    assert.ok(edgeCostSql(6, 'reverse_cost').startsWith('CASE WHEN reverse_cost < 0 THEN -1'));
  });

  it('odrzuca niepoprawne wartości (żeby do SQL trafiały tylko liczby)', () => {
    for (const bad of [NaN, Infinity, -1]) assert.throws(() => edgeCostSql(bad));
  });

  it('poziomy wrażliwości rosną: niska < średnia < wysoka', () => {
    assert.ok(SENSITIVITY.low < SENSITIVITY.medium && SENSITIVITY.medium < SENSITIVITY.high);
  });
});

describe('limit objazdu', () => {
  it('+50% pozwala na trasę do 1,5× dłuższą', () => {
    assert.equal(withinDetour(1500, 1000, 0.5), true);
    assert.equal(withinDetour(1501, 1000, 0.5), false);
  });

  it('brak limitu (null) akceptuje każdą długość', () => {
    assert.equal(withinDetour(99_999, 1000, null), true);
  });

  it('drabina wrażliwości: pierwotna i 5 kolejnych połówek', () => {
    assert.deepEqual(sensitivityLadder(6), [6, 3, 1.5, 0.75, 0.375, 0.1875]);
  });
});

describe('wybór cichej trasy z limitem objazdu', () => {
  // symulacja: im większa wrażliwość, tym dłuższy objazd (bez bazy danych)
  const lengthFor = (s: number) => 1000 + s * 200;

  it('mieści się od razu — wrażliwość bez zmian', async () => {
    const calls: number[] = [];
    const choice = await chooseQuietRoute(2.5, 1000, 1, async (s) => (calls.push(s), { pathM: lengthFor(s) }));
    assert.equal(choice.limited, false);
    assert.equal(choice.sensitivity, 2.5);
    assert.deepEqual(calls, [2.5]);
  });

  it('za długa trasa: wrażliwość jest zmniejszana, aż mieści się w limicie', async () => {
    const calls: number[] = [];
    // limit +50% = 1500 m; s=6 -> 2200, 3 -> 1600, 1.5 -> 1300 (mieści się)
    const choice = await chooseQuietRoute(6, 1000, 0.5, async (s) => (calls.push(s), { pathM: lengthFor(s) }));
    assert.equal(choice.limited, true);
    assert.equal(choice.sensitivity, 1.5);
    assert.deepEqual(calls, [6, 3, 1.5]);
  });

  it('żadna cicha trasa nie mieści się: wynik null i flaga limited', async () => {
    const choice = await chooseQuietRoute(6, 1000, 0, async () => ({ pathM: 1200 }));
    assert.equal(choice.route, null);
    assert.equal(choice.sensitivity, 0);
    assert.equal(choice.limited, true);
  });

  it('bez limitu bierze pierwszą próbę', async () => {
    const choice = await chooseQuietRoute(6, 1000, null, async (s) => ({ pathM: lengthFor(s) }));
    assert.equal(choice.sensitivity, 6);
    assert.equal(choice.limited, false);
  });
});
