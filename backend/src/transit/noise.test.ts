import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dayType, warsawClock } from './clock';
import { transitLeq } from './noise';

describe('hałas komunikacji i czas lokalny', () => {
  it('brak przejazdów = brak hałasu komunikacji', () => {
    assert.equal(transitLeq(0, 0), null);
  });

  it('podwojenie liczby przejazdów dodaje ok. 3 dB; tramwaj głośniejszy od autobusu', () => {
    const one = transitLeq(10, 0)!;
    assert.ok(Math.abs(transitLeq(20, 0)! - one - 3) < 0.1);
    assert.ok(transitLeq(10, 0)! > transitLeq(0, 10)!);
    assert.ok(one > 55 && one < 65); // 10 tramwajów na godzinę ≈ 58 dB
  });

  it('dzień tygodnia i minuty w czasie Wrocławia (także zimą/latem)', () => {
    assert.deepEqual(warsawClock(new Date('2026-12-07T23:30:00Z')), { weekday: 1, minutes: 30 }); // wtorek 0:30 (CET)
    assert.deepEqual(warsawClock(new Date('2026-07-05T08:15:00Z')), { weekday: 6, minutes: 615 }); // niedziela 10:15 (CEST)
    assert.deepEqual([0, 4, 5, 6].map(dayType), [0, 0, 1, 2]);
  });
});
