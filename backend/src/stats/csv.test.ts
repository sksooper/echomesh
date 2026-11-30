import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csvCell, toCsv } from './csv';

describe('CSV', () => {
  it('liczby mają przecinek dziesiętny, brak wartości daje pustą komórkę', () => {
    assert.equal(csvCell(55.3), '55,3');
    assert.equal(csvCell(null), '');
    assert.equal(csvCell(undefined), '');
  });

  it('tekst z separatorem, cudzysłowem lub nową linią jest ujęty w cudzysłów', () => {
    assert.equal(csvCell('Rynek; Wrocław'), '"Rynek; Wrocław"');
    assert.equal(csvCell('Pan "X"'), '"Pan ""X"""');
    assert.equal(csvCell('a\nb'), '"a\nb"');
  });

  it('komórki zaczynające się od = + - @ nie mogą stać się formułą', () => {
    for (const bad of ['=SUM(A1)', '+1', '-1', '@cmd']) assert.ok(csvCell(bad).startsWith("'"), bad);
  });

  it('cały plik: BOM, nagłówek, wiersze rozdzielone CRLF', () => {
    const csv = toCsv([{ name: 'Rynek', avg: 55.5 }], [
      { key: 'name', header: 'Czujnik' },
      { key: 'avg', header: 'Średni hałas (dB)' },
    ]);
    assert.equal(csv, '\uFEFFCzujnik;Średni hałas (dB)\r\nRynek;55,5\r\n');
  });
});
