import { Lang, tk, tr } from '../i18n/i18n';
import type { NoiseType } from './analysis';

/** Nazwy typów hałasu do opisu alertu na mapie (klucze tłumaczeń). */
export const NOISE_TYPE_LABEL: Record<NoiseType, string> = {
  music: tk('głośna muzyka'),
  construction: tk('prace budowlane'),
  traffic: tk('hałas uliczny'),
  alarm: tk('alarm lub syrena'),
  fireworks: tk('huki i petardy'),
  voices: tk('krzyki'),
  animals: tk('szczekanie'),
  other: tk('hałas'),
};

/** "Zgłoszenie mieszkańca: głośna muzyka" w wybranym języku — bez treści zgłoszenia (prywatność). */
export function describeReportAlert(lang: Lang, noiseType: string | null): string {
  const key = noiseType && noiseType in NOISE_TYPE_LABEL ? NOISE_TYPE_LABEL[noiseType as NoiseType] : NOISE_TYPE_LABEL.other;
  return tr(lang, 'Zgłoszenie mieszkańca: {type}', { type: tr(lang, key) });
}

/** Opis zapisywany w bazie przy zatwierdzeniu zgłoszenia (po polsku). */
export const alertDescription = (noiseType: string | null) => describeReportAlert('pl', noiseType);
