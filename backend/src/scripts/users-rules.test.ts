import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { passwordProblem } from './users-rules';

describe('hasła kont tworzonych z serwera', () => {
  it('przyjmuje długie hasło z małą i wielką literą oraz cyfrą', () => {
    assert.equal(passwordProblem('Zielony-Most-2026', 'jan@uni.pl'), null);
  });

  it('odrzuca za krótkie, bez cyfr / wielkich liter i zawierające nazwę z e-maila', () => {
    assert.match(passwordProblem('Krotkie1', 'jan@uni.pl')!, /12/);
    assert.match(passwordProblem('dlugie-haslo-bez-wielkich-1', 'jan@uni.pl')!, /wielką/);
    assert.match(passwordProblem('Jan-Haslo-12345', 'jan@uni.pl')!, /e-mail/);
  });
});
