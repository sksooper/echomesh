import { useEffect, useState } from 'react';
import { getKpi, Kpi } from '../api';

const RANGES = [
  { value: 6, label: 'Ostatnie 6 h' },
  { value: 24, label: 'Ostatnie 24 h' },
  { value: 72, label: 'Ostatnie 3 dni' },
  { value: 168, label: 'Ostatnie 7 dni' },
];

const dbText = (v: number | null) => (v === null ? '—' : `${v.toFixed(1).replace('.', ',')} dB`);

/** Pulpit analityka: karty KPI (średni hałas, czujniki online, anomalie, godzina szczytu) dla wybranego zakresu czasu. */
export default function AnalyticsView() {
  const [hours, setHours] = useState(24);
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = () =>
      getKpi(hours)
        .then((k) => {
          setKpi(k);
          setError(false);
        })
        .catch(() => setError(true));
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [hours]);

  const card = (label: string, value: string, hint?: string) => (
    <div className="rounded-lg bg-white p-4 shadow ring-1 ring-slate-200">
      <div className="whitespace-nowrap text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 whitespace-nowrap text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 whitespace-nowrap text-xs text-slate-500">{hint}</div>}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="whitespace-nowrap text-lg font-semibold">Analityka hałasu</h2>
        <select
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
        >
          {RANGES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-sm text-red-600">Nie udało się pobrać danych.</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {card('Średni hałas', dbText(kpi?.avgDb ?? null))}
        {card('Czujniki online', kpi ? `${kpi.sensorsOnline} / ${kpi.sensorsTotal}` : '—', 'aktywne ze świeżym odczytem')}
        {card('Anomalie', kpi ? String(kpi.anomalies) : '—', 'alerty w wybranym zakresie')}
        {card(
          'Godzina szczytu',
          kpi?.peakHour ? `${String(kpi.peakHour.hour).padStart(2, '0')}:00` : '—',
          kpi?.peakHour ? `średnio ${dbText(kpi.peakHour.avgDb)}` : undefined,
        )}
      </div>
    </div>
  );
}
