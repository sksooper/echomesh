import type { ReviewStatus, ReportStatus } from '../api';
import { t, tk } from '../i18n';

// Typy hałasu rozpoznawane przez backend (analiza zgłoszenia) -> klucze tłumaczeń
const NOISE_TYPE_LABEL: Record<string, string> = {
  music: tk('Muzyka / impreza'),
  construction: tk('Prace budowlane'),
  traffic: tk('Hałas uliczny'),
  alarm: tk('Alarm / syrena'),
  fireworks: tk('Huki i petardy'),
  voices: tk('Krzyki'),
  animals: tk('Zwierzęta'),
  other: tk('Inny hałas'),
};

/** Nazwa typu hałasu w aktualnym języku; brak typu = "Typ nieokreślony", nieznany typ = jego kod. */
export function noiseTypeLabel(type: string | null): string {
  if (!type) return t('Typ nieokreślony');
  return NOISE_TYPE_LABEL[type] ? t(NOISE_TYPE_LABEL[type]) : type;
}

/** Stan zgłoszenia opisany dla użytkownika: status automatyczny + decyzja moderatora. */
export function reportState(status: ReportStatus, review: ReviewStatus): { label: string; cls: string } {
  if (status === 'planned') return { label: t('Zaplanowane wydarzenie'), cls: 'bg-violet-100 text-violet-700' };
  if (status === 'needs_info') return { label: t('Wymaga doprecyzowania'), cls: 'bg-slate-100 text-slate-700' };
  if (review === 'approved') return { label: t('Zatwierdzone — widoczne na mapie'), cls: 'bg-green-100 text-green-800' };
  if (review === 'rejected') return { label: t('Odrzucone przez analityka'), cls: 'bg-red-100 text-red-700' };
  return { label: t('Czeka na moderację'), cls: 'bg-amber-100 text-amber-800' };
}
