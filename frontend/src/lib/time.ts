import { locale, t } from '../i18n';

/** "teraz", "12 s temu", "5 min temu", "3 h temu" — do pokazania wieku odczytu (w aktualnym języku). */
export function timeAgo(iso: string | null): string {
  if (!iso) return t('brak odczytów');
  const sec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 5) return t('teraz');
  if (sec < 60) return t('{n} s temu', { n: sec });
  if (sec < 3600) return t('{n} min temu', { n: Math.floor(sec / 60) });
  if (sec < 86400) return t('{n} h temu', { n: Math.floor(sec / 3600) });
  return t('{n} d temu', { n: Math.floor(sec / 86400) });
}

/** "20.11, 18:00 – 20.11, 22:00" — czas trwania wydarzenia w lokalnej strefie przeglądarki i formacie aktualnego języka. */
export function formatRange(startIso: string, endIso: string): string {
  // formatter tworzymy przy każdym wywołaniu, bo język może się zmienić w trakcie działania aplikacji
  const format = new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `${format.format(new Date(startIso))} – ${format.format(new Date(endIso))}`;
}
