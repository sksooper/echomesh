import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlanMessages, validatePlan } from './plan-llm';

const IDS = ['close-window', 'earplugs', 'who-night'];

describe('plan ochrony z LLM', () => {
  it('przyjmuje poprawny plan i odrzuca nieznane źródła', () => {
    const steps = validatePlan(
      { steps: [{ horizon: 'now', text: '  Zamknij okno  od ulicy. ', sources: ['close-window', 'made-up'] }] },
      IDS,
    );
    assert.deepEqual(steps, [{ horizon: 'now', text: 'Zamknij okno od ulicy.', sources: ['close-window'] }]);
  });

  it('odrzuca krok bez źródła z bazy wiedzy (model dopisał coś od siebie)', () => {
    assert.equal(validatePlan({ steps: [{ horizon: 'now', text: 'Zadzwoń na policję.', sources: ['x'] }] }, IDS), null);
  });

  it('odrzuca zły horyzont, pusty plan i zły kształt', () => {
    assert.equal(validatePlan({ steps: [{ horizon: 'later', text: 'Coś tam zrób.', sources: ['earplugs'] }] }, IDS), null);
    assert.equal(validatePlan({ steps: [] }, IDS), null);
    assert.equal(validatePlan('nie json', IDS), null);
  });

  it('obcina plan do 6 kroków', () => {
    const step = { horizon: 'now', text: 'Załóż zatyczki do uszu.', sources: ['earplugs'] };
    assert.equal(validatePlan({ steps: Array(9).fill(step) }, IDS)?.length, 6);
  });

  it('prompt zawiera wpisy z id, język użytkownika i koniec wydarzenia', () => {
    const [system, user] = buildPlanMessages(
      { noiseType: 'music', night: true, outdoorDb: 72.4, levelFrom: 'typical', setting: null, event: { title: 'Koncert', endsAt: '23:00' } },
      [{ id: 'earplugs', horizon: 'now', measure: 'earplugs', source: 'EN 352', title: 'Zatyczki', text: 'Załóż zatyczki.', score: 3 }],
      'uk',
    );
    assert.match(system.content, /Ukrainian/);
    assert.match(user.content, /\[earplugs\] \(now\)/);
    assert.match(user.content, /ends at 23:00/);
    assert.match(user.content, /72 dB/);
  });
});
