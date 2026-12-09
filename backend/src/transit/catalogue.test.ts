import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { catalogueFileIds, fileUrl, inForce, pickFeed } from './catalogue';

describe('wybór rozkładu z API otwartych danych', () => {
  it('czyta identyfikatory plików, od najnowszego, bez powtórzeń', () => {
    assert.deepEqual(catalogueFileIds({ id: 6, active: true, pliki: [168, 170, 149, 155, 170] }), [170, 168, 155, 149]);
    assert.throws(() => catalogueFileIds({ id: 6 }), /pliki/);
    assert.equal(fileUrl(170), 'https://open-data.cui.wroclaw.pl/hdb/download/170/');
  });

  it('rozkład obowiązuje od pierwszego do ostatniego dnia włącznie', () => {
    const c = { validFrom: '2026-12-07', validTo: '2026-12-13' };
    assert.equal(inForce(c, '2026-12-07'), true);
    assert.equal(inForce(c, '2026-12-13'), true);
    assert.equal(inForce(c, '2026-12-14'), false);
    assert.equal(inForce({ validFrom: null, validTo: null }, '2026-12-09'), false);
  });

  it('wybiera obowiązujący, a nie najnowszy (opublikowany z wyprzedzeniem)', () => {
    const next = { id: 172, validFrom: '2026-12-14', validTo: '2026-12-20' };
    const current = { id: 170, validFrom: '2026-12-07', validTo: '2026-12-13' };
    const old = { id: 168, validFrom: '2026-11-30', validTo: '2026-12-31' };
    assert.equal(pickFeed([next, current, old], '2026-12-09')?.id, 170); // obowiązują 170 i 168 — późniejszy start
  });

  it('gdy nic nie obowiązuje: ostatni rozpoczęty, a gdy wszystkie przyszłe — najbliższy', () => {
    const past = { id: 160, validFrom: '2026-11-01', validTo: '2026-11-15' };
    const older = { id: 150, validFrom: '2026-10-01', validTo: '2026-10-15' };
    const future = { id: 180, validFrom: '2027-01-04', validTo: '2027-01-10' };
    assert.equal(pickFeed([future, past, older], '2026-12-09')?.id, 160);
    assert.equal(pickFeed([future, { ...future, id: 181, validFrom: '2027-01-11' }], '2026-12-09')?.id, 180);
    assert.equal(pickFeed([], '2026-12-09'), null);
  });
});
