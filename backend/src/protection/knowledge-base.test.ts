import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KNOWLEDGE_BASE } from './knowledge-base';

const NOISE_TYPES = ['music', 'construction', 'traffic', 'alarm', 'fireworks', 'voices', 'animals', 'other'];

describe('baza wiedzy', () => {
  it('ma unikalne id w formacie kebab-case', () => {
    const ids = KNOWLEDGE_BASE.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('każdy wpis ma tytuł i treść we wszystkich językach oraz źródło', () => {
    for (const e of KNOWLEDGE_BASE) {
      for (const lang of ['pl', 'en', 'uk'] as const) {
        assert.ok(e.title[lang].trim().length > 0, `${e.id}: brak tytułu (${lang})`);
        assert.ok(e.text[lang].trim().length >= 20, `${e.id}: za krótka treść (${lang})`);
      }
      assert.ok(e.source.trim().length > 0, `${e.id}: brak źródła`);
    }
  });

  it('używa tylko znanych typów hałasu', () => {
    for (const e of KNOWLEDGE_BASE) for (const t of e.noiseTypes) assert.ok(NOISE_TYPES.includes(t), `${e.id}: ${t}`);
  });

  it('dla każdego typu hałasu ma co najmniej jeden wpis "teraz"', () => {
    for (const t of NOISE_TYPES) {
      const found = KNOWLEDGE_BASE.some((e) => e.horizon === 'now' && (e.noiseTypes.length === 0 || e.noiseTypes.includes(t as never)));
      assert.ok(found, t);
    }
  });
});
