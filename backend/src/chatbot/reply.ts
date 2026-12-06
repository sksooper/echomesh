/*
 * Odpowiedź chatbota na zgłoszenie — w języku użytkownika (klucze = teksty polskie, słowniki w src/i18n).
 * Czysty moduł bez bazy i HTTP, więc łatwo go testować (reply.test.ts).
 */
import type { CityEvent } from '../city-events/city-events.service';
import { Lang, localeOf, tr } from '../i18n/i18n';
import type { ReportAnalysis } from './analysis';
import type { ReportStatus } from './chatbot.service';

export interface Verification {
  status: ReportStatus;
  event: CityEvent | null;
  matchedBy: 'location' | 'name' | null;
}

/** Wydarzenie z czasem trwania w strefie Wrocławia, w formacie języka użytkownika. */
function describeEvent(event: CityEvent, lang: Lang): { title: string; time: string } {
  const format = new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return { title: event.title, time: `${format.format(event.startTime)} – ${format.format(event.endTime)}` };
}

/** Odpowiedź chatbota dla użytkownika w jego języku (klucze = teksty polskie, słowniki w src/i18n). */
export function buildReply(analysis: ReportAnalysis, v: Verification, lang: Lang = 'pl'): string {
  if (v.status === 'planned' && v.event) {
    const event = describeEvent(v.event, lang);
    return v.matchedBy === 'location'
      ? tr(lang, 'W pobliżu trwa wydarzenie „{title}” ({time}). Hałas jest zaplanowany, więc zgłoszenie nie trafi do analityka.', event)
      : tr(lang, 'Z opisu wynika, że chodzi o wydarzenie „{title}” ({time}). Hałas jest zaplanowany, więc zgłoszenie nie trafi do analityka.', event);
  }
  if (v.status === 'incident') {
    return tr(lang, 'Dziękuję! Zgłoszenie zapisane i czeka na weryfikację analityka. Po zatwierdzeniu pojawi się na mapie dla wszystkich (bez treści Twojej wiadomości).');
  }
  // needs_info
  if (analysis.issues.includes('gibberish')) {
    return tr(lang, 'Treść wygląda na test lub przypadkowe znaki. Opisz proszę własnymi słowami, jaki hałas słyszysz.');
  }
  if (analysis.issues.includes('future_event')) {
    return tr(lang, 'Opisujesz zdarzenie, które jeszcze się nie odbyło. Zgłoś hałas, gdy już go usłyszysz.');
  }
  return tr(lang, 'Nie jestem pewien, czy opisujesz hałas. Napisz, co dokładnie słyszysz (np. muzyka, wiercenie, krzyki) i skąd dobiega.');
}
