/*
 * Tłumaczenia interfejsu (PL / EN / UA) — własna, mała implementacja bez dodatkowych bibliotek.
 *
 * Zasada: KLUCZEM tłumaczenia jest tekst POLSKI (język domyślny). W kodzie piszemy t('Wyloguj'),
 * słowniki locales/en.json i locales/uk.json mapują polski tekst na angielski / ukraiński.
 * Brak wpisu w słowniku = wyświetla się tekst polski (interfejs nigdy nie pokaże "pustego" klucza).
 * Kompletność słowników sprawdza skrypt `npm run check:i18n` (uruchamiany też w CI).
 *
 * Wstawki: t('Moderacja ({n})', { n: 3 }) — nazwy w klamrach muszą być takie same we wszystkich językach.
 */
import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import en from './locales/en.json';
import uk from './locales/uk.json';

export type Lang = 'pl' | 'en' | 'uk';

/** Języki w przełączniku. Kod "uk" to ISO 639-1 dla ukraińskiego; na przycisku pokazujemy "UA". */
export const LANGS: { code: Lang; label: string; name: string }[] = [
  { code: 'pl', label: 'PL', name: 'Polski' },
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'uk', label: 'UA', name: 'Українська' },
];

const DICTS: Record<Lang, Record<string, string>> = { pl: {}, en, uk };
/** Format liczb i dat (Intl) dla każdego języka. */
const LOCALES: Record<Lang, string> = { pl: 'pl-PL', en: 'en-GB', uk: 'uk-UA' };
const STORAGE_KEY = 'echomesh.lang';

function savedLang(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'pl' || v === 'en' || v === 'uk') return v;
  } catch {
    /* np. tryb prywatny — zostaje domyślny */
  }
  return 'pl';
}

// Aktualny język trzymamy też poza Reactem, żeby funkcje pomocnicze (lib/*.ts) mogły tłumaczyć bez hooków.
// Komponenty i tak przerysowują się po zmianie języka, bo korzystają z useI18n().
let current: Lang = savedLang();

export type Params = Record<string, string | number>;

function lookup(key: string): string {
  return DICTS[current][key] ?? key;
}

/** Tłumaczy tekst (polski klucz) na aktualny język i wstawia parametry {nazwa}. */
export function t(key: string, params?: Params): string {
  const text = lookup(key);
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/**
 * Jak t(), ale parametrami mogą być elementy React (np. pogrubiony fragment zdania).
 * Dzięki temu tłumacz widzi CAŁE zdanie i może zmienić kolejność słów, a kod nie skleja zdań z kawałków.
 */
export function tx(key: string, params: Record<string, ReactNode>): ReactNode {
  const parts = lookup(key).split(/(\{\w+\})/g);
  return parts.map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part);
    return <Fragment key={i}>{m && m[1] in params ? params[m[1]] : part}</Fragment>;
  });
}

/** Oznacza tekst jako klucz tłumaczenia BEZ tłumaczenia go (np. etykiety w stałych); tłumaczy się później przez t(). */
export const tk = (key: string) => key;

/** Aktualny język (np. dla rozpoznawania mowy). */
export const currentLang = () => current;
/** Locale dla Intl (daty, liczby). */
export const locale = () => LOCALES[current];

/** Liczba z ustaloną liczbą miejsc po przecinku w formacie aktualnego języka ("61,5" po polsku, "61.5" po angielsku). */
export function formatNumber(value: number, digits = 1): string {
  return new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

type I18nState = { lang: Lang; setLang: (lang: Lang) => void; t: typeof t; tx: typeof tx };
const I18nContext = createContext<I18nState | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);

  const setLang = useCallback((next: Lang) => {
    current = next; // najpierw zmienna modułu — przerysowane komponenty od razu tłumaczą na nowy język
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignorujemy */
    }
  }, []);

  // atrybut lang na <html>: poprawna wymowa czytników ekranu i dzielenie wyrazów
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // `lang` w zależnościach: nowy obiekt kontekstu po zmianie języka = przerysowanie wszystkich użytkowników useI18n()
  const value = useMemo(() => ({ lang, setLang, t, tx }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Hook dla komponentów: zwraca t() i aktualny język; zmiana języka przerysowuje komponent. */
export function useI18n(): I18nState {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n musi być użyty wewnątrz <I18nProvider>');
  return ctx;
}
