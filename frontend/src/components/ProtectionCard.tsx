import { useState } from 'react';
import { Horizon, Measure, ProtectionPlan, sendPlanFeedback } from '../api';
import { formatNumber, locale, tk, useI18n } from '../i18n';
import { availableMeasures, exposure, MEASURE_DB, Verdict } from '../lib/exposure';

const HORIZON_LABEL: Record<Horizon, string> = {
  now: tk('Teraz'),
  tonight: tk('Na noc'),
  recurring: tk('Jeśli się powtarza'),
};

const MEASURE_LABEL: Record<Measure, string> = {
  window: tk('Zamknięte okno'),
  room: tk('Pokój po cichej stronie'),
  earplugs: tk('Zatyczki do uszu'),
  whiteNoise: tk('Szum w tle'),
};

const VERDICT: Record<Verdict, { text: string; bar: string; label: string }> = {
  ok: { text: 'text-green-700', bar: 'bg-green-500', label: tk('Poniżej zalecenia WHO ({limit} dB) — wystarczająco cicho.') },
  warn: { text: 'text-amber-700', bar: 'bg-amber-400', label: tk('Nieco powyżej zalecenia WHO ({limit} dB) — dołóż kolejny środek.') },
  bad: { text: 'text-red-700', bar: 'bg-red-500', label: tk('Wyraźnie powyżej zalecenia WHO ({limit} dB) — te środki nie wystarczą.') },
};

// skala paska: 20–90 dB
const SCALE_MIN = 20;
const SCALE_MAX = 90;
const pct = (db: number) => `${Math.min(100, Math.max(0, ((db - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100))}%`;

type Props = { plan: ProtectionPlan; reportId: number };

/**
 * Plan ochrony przed hałasem pod odpowiedzią chatbota: kalkulator ekspozycji (ile dB dociera do ucha przy wybranych
 * środkach), kroki planu z numerami źródeł z bazy wiedzy i ocena 👍/👎, która wpływa na ranking wpisów.
 */
export default function ProtectionCard({ plan, reportId }: Props) {
  const { t } = useI18n();
  const allowed = availableMeasures(plan.setting);
  const [measures, setMeasures] = useState<Measure[]>(plan.measures.filter((m) => allowed.includes(m)));
  const [feedback, setFeedback] = useState<'idle' | 'sent' | 'error'>('idle');

  const result = exposure(plan.outdoorDb, plan.setting, measures, plan.night);
  const verdict = VERDICT[result.verdict];
  const sourceNo = (id: string) => plan.sources.findIndex((s) => s.id === id) + 1;
  const toggle = (m: Measure) => setMeasures((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));

  const rate = async (helpful: boolean) => {
    try {
      await sendPlanFeedback(reportId, helpful, plan.sources.map((s) => s.id));
      setFeedback('sent');
    } catch {
      setFeedback('error');
    }
  };

  const endsAt = plan.event
    ? new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(plan.event.endsAt))
    : null;

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-blue-200 bg-white p-2 text-xs text-slate-700">
      <div className="font-semibold text-slate-900">🛡 {t('Plan ochrony przed hałasem')}</div>

      <p>
        {plan.level.kind === 'sensor'
          ? t('Hałas u źródła: ok. {db} dB (czujnik „{name}”, {m} m stąd).', {
              db: formatNumber(plan.outdoorDb, 0),
              name: plan.level.sensorName,
              m: plan.level.distanceM,
            })
          : t('Hałas u źródła: ok. {db} dB (typowy poziom dla tego rodzaju hałasu).', { db: formatNumber(plan.outdoorDb, 0) })}
        {plan.event && endsAt && <> {t('Wydarzenie „{title}” kończy się o {time}.', { title: plan.event.title, time: endsAt })}</>}
      </p>

      {/* kalkulator ekspozycji */}
      <div className="space-y-1.5 rounded bg-slate-50 p-2">
        <div className="font-medium text-slate-800">{t('Ile hałasu dotrze do Ciebie?')}</div>
        <div className="flex flex-wrap gap-1">
          {allowed.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={measures.includes(m)}
              onClick={() => toggle(m)}
              className={`rounded-full border px-2 py-0.5 ${
                measures.includes(m) ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-300 hover:bg-white'
              }`}
            >
              {t(MEASURE_LABEL[m])} {MEASURE_DB[m] > 0 ? `−${MEASURE_DB[m]} dB` : t('(maskuje)')}
            </button>
          ))}
        </div>
        <div className="relative h-2 rounded-full bg-slate-200" role="img" aria-label={t('Przy uchu: ok. {db} dB', { db: result.earDb })}>
          <div className={`h-2 rounded-full ${verdict.bar}`} style={{ width: pct(result.earDb) }} />
          {/* znacznik zalecenia WHO */}
          <div className="absolute -top-0.5 h-3 w-0.5 bg-slate-800" style={{ left: pct(result.limit) }} title={`WHO ${result.limit} dB`} />
        </div>
        <div className={verdict.text}>
          <span className="font-semibold">{t('Przy uchu: ok. {db} dB', { db: result.earDb })}</span> · {t(verdict.label, { limit: result.limit })}
          {measures.includes('whiteNoise') && <> {t('Szum nie ścisza hałasu, ale go zagłusza — łatwiej zasnąć.')}</>}
        </div>
      </div>

      {/* kroki planu pogrupowane wg horyzontu */}
      {(['now', 'tonight', 'recurring'] as Horizon[]).map((h) => {
        const steps = plan.steps.filter((s) => s.horizon === h);
        if (steps.length === 0) return null;
        return (
          <div key={h}>
            <div className="font-medium text-slate-800">{t(HORIZON_LABEL[h])}</div>
            <ul className="list-disc space-y-0.5 pl-4">
              {steps.map((s) => (
                <li key={s.text}>
                  {s.text}{' '}
                  {s.sources.map((id) => (
                    <sup key={id} className="text-blue-700">
                      [{sourceNo(id)}]
                    </sup>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <details>
        <summary className="cursor-pointer text-slate-500">
          {plan.composedBy === 'llm' ? t('Źródła — plan ułożony przez AI z bazy wiedzy') : t('Źródła — plan z bazy wiedzy')}
        </summary>
        <ol className="mt-1 space-y-0.5">
          {plan.sources.map((s, i) => (
            <li key={s.id}>
              [{i + 1}] {s.title} — <span className="text-slate-500">{s.source}</span>
            </li>
          ))}
        </ol>
      </details>

      <div className="flex items-center gap-2 border-t pt-1.5">
        {feedback === 'sent' ? (
          <span className="text-slate-500">{t('Dziękujemy za ocenę!')}</span>
        ) : (
          <>
            <span>{t('Czy plan pomógł?')}</span>
            <button type="button" onClick={() => rate(true)} className="rounded border border-slate-300 px-1.5 hover:bg-slate-50" aria-label={t('Tak')}>
              👍
            </button>
            <button type="button" onClick={() => rate(false)} className="rounded border border-slate-300 px-1.5 hover:bg-slate-50" aria-label={t('Nie')}>
              👎
            </button>
            {feedback === 'error' && <span className="text-red-600">{t('Nie udało się zapisać oceny.')}</span>}
          </>
        )}
      </div>
    </div>
  );
}
