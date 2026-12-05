import { useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { downloadReport, getHourly, getKpi, HourlyPoint, Kpi, Sensor } from '../api';
import { tk, useI18n } from '../i18n';
import { pivotHourly } from '../lib/chart';
import { formatDb } from '../lib/format';

const RANGES = [
  { value: 6, label: tk('Ostatnie 6 h') },
  { value: 24, label: tk('Ostatnie 24 h') },
  { value: 72, label: tk('Ostatnie 3 dni') },
  { value: 168, label: tk('Ostatnie 7 dni') },
];

const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2'];
// Siatka, osie i dymek wykresu biorą kolory ze zmiennych motywu (tailwind.config.js), więc pasują do jasnego i ciemnego
const GRID = 'rgb(var(--slate-200))';
const AXIS = { fill: 'rgb(var(--slate-500))', fontSize: 12 };
const TOOLTIP = { backgroundColor: 'rgb(var(--white))', borderColor: 'rgb(var(--slate-200))', color: 'rgb(var(--slate-900))' };


/** Pulpit analityka: karty KPI (średni hałas, czujniki online, anomalie, godzina szczytu) dla wybranego zakresu czasu. */
export default function AnalyticsView({ sensors }: { sensors: Sensor[] }) {
  const { t } = useI18n();
  const [hours, setHours] = useState(24);
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const [points, setPoints] = useState<HourlyPoint[]>([]);
  const [sensorId, setSensorId] = useState<number | null>(null); // null = wszystkie czujniki
  const [error, setError] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const load = () =>
      Promise.all([getKpi(hours), getHourly(hours)])
        .then(([k, h]) => {
          setKpi(k);
          setPoints(h);
          setError(false);
        })
        .catch(() => setError(true));
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [hours]);

  const { rows, series } = pivotHourly(points, sensorId);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadReport(hours);
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  };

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
        <h2 className="whitespace-nowrap text-lg font-semibold">{t('Analityka hałasu')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            {RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {t(r.label)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportCsv}
            disabled={exporting}
            className="whitespace-nowrap rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? t('Pobieram…') : t('Eksport CSV')}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{t('Nie udało się pobrać danych.')}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {card(t('Średni hałas'), formatDb(kpi?.avgDb ?? null))}
        {card(t('Czujniki online'), kpi ? `${kpi.sensorsOnline} / ${kpi.sensorsTotal}` : '—', t('aktywne ze świeżym odczytem'))}
        {card(t('Anomalie'), kpi ? String(kpi.anomalies) : '—', t('alerty w wybranym zakresie'))}
        {card(
          t('Godzina szczytu'),
          kpi?.peakHour ? `${String(kpi.peakHour.hour).padStart(2, '0')}:00` : '—',
          kpi?.peakHour ? t('średnio {db}', { db: formatDb(kpi.peakHour.avgDb) }) : undefined,
        )}
      </div>

      <section className="rounded-lg bg-white p-4 shadow ring-1 ring-slate-200">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="whitespace-nowrap font-medium">{t('Poziom hałasu w czasie (średnie godzinowe)')}</h3>
          <select
            value={sensorId ?? ''}
            onChange={(e) => setSensorId(e.target.value === '' ? null : Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">{t('Wszystkie czujniki')}</option>
            {sensors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">{t('Brak pomiarów w wybranym zakresie.')}</p>
        ) : (
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
              <XAxis dataKey="label" minTickGap={32} tick={AXIS} stroke={GRID} />
              <YAxis domain={[40, 100]} unit=" dB" width={64} tick={AXIS} stroke={GRID} />
              <Tooltip contentStyle={TOOLTIP} labelStyle={{ color: TOOLTIP.color }} />
              <Legend />
              {/* próg alertu (domyślnie 75 dB) */}
              <ReferenceLine y={75} stroke="#dc2626" strokeDasharray="4 4" />
              {series.map((name, i) => (
                <Line key={name} type="monotone" dataKey={name} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </section>
    </div>
  );
}
