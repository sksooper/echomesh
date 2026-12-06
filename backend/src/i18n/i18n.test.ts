import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DICTIONARIES, formatDecimal, parseLang, tr } from './i18n';

describe('parseLang (nagłówek Accept-Language)', () => {
  it('rozpoznaje kody wysyłane przez frontend', () => {
    assert.equal(parseLang('pl'), 'pl');
    assert.equal(parseLang('en'), 'en');
    assert.equal(parseLang('uk'), 'uk');
  });

  it('rozumie pełny nagłówek przeglądarki i bierze pierwszy obsługiwany język', () => {
    assert.equal(parseLang('en-GB,en;q=0.9,pl;q=0.8'), 'en');
    assert.equal(parseLang('de-DE,de;q=0.9,uk;q=0.8'), 'uk');
    assert.equal(parseLang('UK-ua'), 'uk');
    assert.equal(parseLang('ua'), 'uk'); // kod kraju zamiast kodu języka
  });

  it('brak nagłówka lub nieobsługiwany język -> polski', () => {
    assert.equal(parseLang(undefined), 'pl');
    assert.equal(parseLang(''), 'pl');
    assert.equal(parseLang('de-DE,fr'), 'pl');
  });
});

describe('tr i formatowanie liczb', () => {
  it('brak tłumaczenia = tekst polski; parametry są wstawiane', () => {
    assert.equal(tr('en', 'Taki klucz nie istnieje {x}', { x: 1 }), 'Taki klucz nie istnieje 1');
    assert.equal(tr('pl', 'Wynik: {n} / {n}', { n: 3 }), 'Wynik: 3 / 3');
  });

  it('separator dziesiętny zależy od języka', () => {
    assert.equal(formatDecimal('pl', 92), '92,0');
    assert.equal(formatDecimal('en', 92), '92.0');
    assert.equal(formatDecimal('uk', 81.25), '81,3');
  });
});

describe('słowniki (en.ts, uk.ts)', () => {
  // Testy uruchamiają się z dist/, a źródła leżą obok w src/ — klucze zbieramy z plików .ts (bez testów)
  const srcDir = join(__dirname, '..', '..', 'src');
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('test.ts') ? [join(dir, e.name)] : [],
    );
  const CALL = /\btr\(\s*\w+\s*,\s*'((?:[^'\\]|\\.)*)'|\btk\(\s*'((?:[^'\\]|\\.)*)'/g;
  const used = new Set<string>();
  for (const file of files(srcDir)) {
    for (const m of readFileSync(file, 'utf8').matchAll(CALL)) used.add((m[1] ?? m[2]).replace(/\\'/g, "'"));
  }
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

  for (const [lang, dict] of Object.entries(DICTIONARIES)) {
    it(`[${lang}] każdy tekst z kodu ma tłumaczenie z tymi samymi wstawkami {…}`, () => {
      const missing = [...used].filter((k) => !(k in dict));
      assert.deepEqual(missing, [], 'brakujące tłumaczenia');
      const wrong = [...used].filter((k) => placeholders(k) !== placeholders(dict[k]));
      assert.deepEqual(wrong, [], 'inne wstawki {…} niż w kluczu');
    });

    it(`[${lang}] słownik nie zawiera nieużywanych kluczy`, () => {
      assert.deepEqual(
        Object.keys(dict).filter((k) => !used.has(k)),
        [],
      );
    });
  }
});
