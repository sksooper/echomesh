import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LoginThrottle } from './login-throttle';

const MIN = 60_000;

describe('ograniczenie prób logowania', () => {
  it('do limitu błędnych prób nie blokuje', () => {
    const t = new LoginThrottle(3, 15 * MIN);
    for (let i = 0; i < 2; i++) t.recordFailure('a@x.pl', 1_000);
    assert.equal(t.retryAfterSeconds('a@x.pl', 2_000), 0);
  });

  it('po przekroczeniu limitu blokuje i podaje czas oczekiwania', () => {
    const t = new LoginThrottle(3, 15 * MIN);
    for (let i = 0; i < 3; i++) t.recordFailure('a@x.pl', 0);
    assert.equal(t.retryAfterSeconds('a@x.pl', 60_000), 14 * 60);
  });

  it('blokada wygasa po upływie okna', () => {
    const t = new LoginThrottle(3, 15 * MIN);
    for (let i = 0; i < 3; i++) t.recordFailure('a@x.pl', 0);
    assert.equal(t.retryAfterSeconds('a@x.pl', 15 * MIN + 1), 0);
  });

  it('udane logowanie zeruje licznik, a inne konta nie są dotknięte', () => {
    const t = new LoginThrottle(2, 15 * MIN);
    t.recordFailure('a@x.pl', 0);
    t.recordFailure('a@x.pl', 0);
    t.recordFailure('b@x.pl', 0);
    assert.ok(t.retryAfterSeconds('a@x.pl', 1_000) > 0);
    assert.equal(t.retryAfterSeconds('b@x.pl', 1_000), 0);
    t.reset('a@x.pl');
    assert.equal(t.retryAfterSeconds('a@x.pl', 1_000), 0);
  });
});
