import { formatNumber, t } from '../i18n';

/** "850 m" albo "3,4 km" (po angielsku "3.4 km") — długość trasy w formie czytelnej dla człowieka. */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${formatNumber(meters / 1000, 1)} km`;
}

/** "12 min" albo "1 h 05 min" (po ukraińsku "1 год 05 хв"). */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return t('{m} min', { m: minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return t('{h} h {m} min', { h, m: String(m).padStart(2, '0') });
}

/** "61,5 dB" / "61.5 dB"; brak wartości = "—". */
export function formatDb(value: number | null): string {
  return value === null ? '—' : `${formatNumber(value, 1)} dB`;
}
