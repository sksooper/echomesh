/*
 * Sprawdzenie słowników tłumaczeń (uruchamiane w CI i lokalnie: `npm run check:i18n`).
 *
 * 1. Zbiera z kodu wszystkie klucze użyte w t('…'), tx('…') i tk('…') (polskie teksty).
 * 2. Dla każdego języka (en, uk) sprawdza, czy:
 *    - każdy klucz z kodu ma tłumaczenie (BŁĄD, jeśli brak),
 *    - tłumaczenie ma te same wstawki {nazwa} co klucz (BŁĄD, jeśli inne),
 *    - słownik nie zawiera kluczy, których kod już nie używa (OSTRZEŻENIE — do posprzątania).
 * Bez zależności: czysty Node.js. Klucze muszą być literałami w apostrofach, np. t('Wyloguj').
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const LANGS = ['en', 'uk'];

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

// t('…'), tx('…'), tk('…') — także metody, np. i18n.t('…'); \\' w środku to apostrof w tekście
const CALL = /\b(?:t|tx|tk)\(\s*'((?:[^'\\]|\\.)*)'/g;
const used = new Map(); // klucz -> plik, w którym wystąpił pierwszy raz
for (const file of sourceFiles(root)) {
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(CALL)) {
    const key = m[1].replace(/\\'/g, "'");
    if (!used.has(key)) used.set(key, file.slice(root.length + 1));
  }
}

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

let errors = 0;
let warnings = 0;
for (const lang of LANGS) {
  const dict = JSON.parse(readFileSync(join(root, 'i18n', 'locales', `${lang}.json`), 'utf8'));
  for (const [key, file] of used) {
    if (!(key in dict)) {
      console.error(`[${lang}] BRAK tłumaczenia: "${key}"  (${file})`);
      errors++;
    } else if (placeholders(key) !== placeholders(dict[key])) {
      console.error(`[${lang}] INNE wstawki {…}: "${key}" -> "${dict[key]}"`);
      errors++;
    }
  }
  for (const key of Object.keys(dict)) {
    if (!used.has(key)) {
      console.warn(`[${lang}] nieużywany klucz: "${key}"`);
      warnings++;
    }
  }
}

console.log(`Klucze w kodzie: ${used.size}; błędy: ${errors}; ostrzeżenia: ${warnings}`);
process.exit(errors > 0 ? 1 : 0);
