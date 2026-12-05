/*
 * Jasny / ciemny motyw. Motyw to klasa "dark" na <html> — Tailwind (tailwind.config.js) podmienia wtedy paletę kolorów.
 * Pierwszy wybór ustawia już skrypt w index.html (przed załadowaniem Reacta), żeby strona nie "mignęła" na biało.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';
export const THEME_STORAGE_KEY = 'echomesh.theme'; // ten sam klucz czyta skrypt w index.html

type ThemeState = { theme: Theme; toggle: () => void };
const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // stan początkowy = to, co ustawił skrypt w index.html (zapisany wybór albo ustawienie systemu)
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'));

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* np. tryb prywatny — motyw działa do odświeżenia strony */
      }
      return next;
    });
  }, []);

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme musi być użyty wewnątrz <ThemeProvider>');
  return ctx;
}
