/*
 * G w RAG (Generation): LLM układa z WYBRANYCH wpisów bazy wiedzy krótki, osobisty plan. Nie wolno mu dodawać
 * porad spoza wpisów — każdy krok musi wskazać id wpisów, na których się opiera. Odpowiedź modelu sprawdzamy;
 * gdy coś się nie zgadza (zły JSON, nieznane id, za długi tekst), używamy planu z reguł.
 */
import type { ChatMessage } from '../chatbot/llm-prompt';
import type { Lang } from '../i18n/i18n';
import type { Horizon } from './knowledge-base';
import type { PlanStep, ScoredEntry } from './plan';

const LANGUAGE_NAME: Record<Lang, string> = { pl: 'Polish', en: 'English', uk: 'Ukrainian' };
const HORIZONS: Horizon[] = ['now', 'tonight', 'recurring'];
const MAX_STEPS = 6;
const MAX_TEXT = 280;

export interface PlanContext {
  noiseType: string;
  night: boolean;
  /** Szacowany poziom hałasu na zewnątrz (dB) i skąd pochodzi. */
  outdoorDb: number;
  levelFrom: string;
  setting: string | null;
  /** Zaplanowane wydarzenie: nazwa i godzina końca (HH:MM, czas Wrocławia). */
  event: { title: string; endsAt: string } | null;
}

export function buildPlanMessages(ctx: PlanContext, entries: ScoredEntry[], lang: Lang): ChatMessage[] {
  const system = [
    'You are a noise-protection assistant of a city noise-monitoring app (Wrocław, Poland).',
    'Build a short, personal action plan ONLY from the numbered knowledge-base entries given by the user.',
    'Do not add advice, numbers, laws or phone numbers that are not in the entries.',
    `Write in ${LANGUAGE_NAME[lang]}, in second person, max ${MAX_STEPS} steps, each step 1-2 short sentences.`,
    'Group steps by horizon: "now" (right now), "tonight" (for sleep tonight), "recurring" (if it keeps happening).',
    'Adapt the wording to the context (time of night, noise type, event end time, noise level).',
    'Reply with JSON only: {"steps":[{"horizon":"now|tonight|recurring","text":"...","sources":["entry-id"]}]}.',
  ].join(' ');

  const context = [
    `Noise type: ${ctx.noiseType}.`,
    `Time: ${ctx.night ? 'night (quiet hours 22:00-6:00)' : 'day'}.`,
    `Estimated outdoor level: ${Math.round(ctx.outdoorDb)} dB (${ctx.levelFrom}).`,
    ctx.setting ? `Noise comes from: ${ctx.setting === 'indoor' ? 'inside the building' : 'outside'}.` : '',
    ctx.event ? `Planned event "${ctx.event.title}" ends at ${ctx.event.endsAt}.` : 'Not a planned event.',
  ]
    .filter(Boolean)
    .join(' ');

  const kb = entries.map((e) => `[${e.id}] (${e.horizon}) ${e.title}: ${e.text} (source: ${e.source})`).join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: `Context: ${context}\n\nKnowledge-base entries:\n${kb}` },
  ];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Sprawdza plan od modelu. Zwraca kroki albo null (wtedy plan z reguł). */
export function validatePlan(raw: unknown, allowedIds: string[]): PlanStep[] | null {
  if (!isRecord(raw) || !Array.isArray(raw.steps)) return null;
  const steps: PlanStep[] = [];
  for (const s of raw.steps.slice(0, MAX_STEPS)) {
    if (!isRecord(s) || !HORIZONS.includes(s.horizon as Horizon) || typeof s.text !== 'string') return null;
    const text = s.text.replace(/\s+/g, ' ').trim();
    if (text.length < 5 || text.length > MAX_TEXT) return null;
    // źródła: tylko id z przekazanych wpisów — krok bez źródła = model coś dopisał od siebie
    const sources = (Array.isArray(s.sources) ? s.sources : []).filter((id): id is string => typeof id === 'string' && allowedIds.includes(id));
    if (sources.length === 0) return null;
    steps.push({ horizon: s.horizon as Horizon, text, sources: [...new Set(sources)] });
  }
  return steps.length > 0 ? steps : null;
}
