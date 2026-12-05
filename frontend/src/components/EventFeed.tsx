import type { AlertItem } from '../api';
import { tk, useI18n } from '../i18n';
import { severity } from '../lib/alerts';
import { formatDb } from '../lib/format';
import { timeAgo } from '../lib/time';

const HOURS = [
  { value: 1, label: '1 h' },
  { value: 6, label: '6 h' },
  { value: 24, label: '24 h' },
  { value: 72, label: tk('3 dni') },
];
const MIN_DB = [
  { value: 0, label: tk('wszystkie') },
  { value: 75, label: '≥ 75 dB' },
  { value: 85, label: '≥ 85 dB' },
];

type Props = {
  alerts: AlertItem[];
  hours: number;
  minDb: number;
  onChange: (f: { hours: number; minDb: number }) => void;
};

export default function EventFeed({ alerts, hours, minDb, onChange }: Props) {
  const { t } = useI18n();
  const select = 'rounded border border-slate-300 bg-white px-2 py-1 text-sm';

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-3 whitespace-nowrap text-sm text-slate-600">
        <label className="flex items-center gap-2">
          {t('Zakres')}
          <select className={select} value={hours} onChange={(e) => onChange({ hours: Number(e.target.value), minDb })}>
            {HOURS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t('Próg')}
          <select className={select} value={minDb} onChange={(e) => onChange({ hours, minDb: Number(e.target.value) })}>
            {MIN_DB.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {alerts.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Brak alertów w wybranym zakresie.')}</p>
      ) : (
        <ul className="divide-y">
          {alerts.map((a) => {
            const sev = severity(a.level);
            const isReport = a.source === 'report'; // alert ze zatwierdzonego zgłoszenia mieszkańca
            return (
              <li key={a.id} className="flex gap-3 py-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${isReport ? 'bg-pink-600' : sev.dot}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
                    <span className="font-medium">{a.sensorName ?? t('Zgłoszenie mieszkańca')}</span>
                    {isReport ? (
                      <span className="font-semibold text-pink-700">{t('zgłoszenie')}</span>
                    ) : (
                      <span className={`font-semibold ${sev.text}`}>
                        {formatDb(a.level)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500">{a.description}</p>
                  <p className="text-xs text-slate-400">
                    {isReport ? t('zatwierdzone przez analityka') : sev.label} · {timeAgo(a.createdAt)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
