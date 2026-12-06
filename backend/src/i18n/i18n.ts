/*
 * Tłumaczenia tekstów, które backend wysyła użytkownikowi (opisy alertów, odpowiedzi chatbota, nagłówki CSV).
 * Ta sama zasada co na froncie: KLUCZEM jest tekst polski, słowniki en.ts / uk.ts mapują go na inne języki,
 * a brak wpisu = tekst polski. Język wybiera klient nagłówkiem HTTP `Accept-Language` (frontend wysyła pl / en / uk).
 * Komunikaty błędów (400, 403…) zostają techniczne po angielsku — interfejs pokazuje własne, przetłumaczone teksty.
 */
import en from './en';
import uk from './uk';

export type Lang = 'pl' | 'en' | 'uk';
export const LANGS: Lang[] = ['pl', 'en', 'uk'];

const DICTS: Record<Lang, Record<string, string>> = { pl: {}, en, uk };
const LOCALES: Record<Lang, string> = { pl: 'pl-PL', en: 'en-GB', uk: 'uk-UA' };

/**
 * Język z nagłówka Accept-Language, np. "uk", "en-GB,en;q=0.9", "pl-PL,pl;q=0.9,en;q=0.8".
 * Bierzemy pierwszy obsługiwany język z listy (przeglądarki podają je od najbardziej preferowanego);
 * "ua" też traktujemy jako ukraiński (częsta pomyłka z kodem kraju). Brak dopasowania = polski.
 */
export function parseLang(header: string | string[] | undefined): Lang {
  const value = Array.isArray(header) ? header.join(',') : (header ?? '');
  for (const part of value.split(',')) {
    const code = part.split(';')[0].trim().toLowerCase().split('-')[0];
    if (code === 'pl' || code === 'en' || code === 'uk') return code;
    if (code === 'ua') return 'uk';
  }
  return 'pl';
}

/** Tłumaczy polski klucz na podany język i wstawia parametry {nazwa}. */
export function tr(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const text = DICTS[lang][key] ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** Oznacza tekst jako klucz tłumaczenia bez tłumaczenia (np. w stałych); tłumaczy się później przez tr(). */
export const tk = (key: string) => key;

/** Locale dla Intl (daty, liczby) w danym języku. */
export const localeOf = (lang: Lang) => LOCALES[lang];

/** Liczba z jednym miejscem po przecinku w formacie języka ("92,0" po polsku, "92.0" po angielsku). */
export function formatDecimal(lang: Lang, value: number): string {
  return new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

/** Słowniki do testów spójności. */
export const DICTIONARIES = { en, uk };
