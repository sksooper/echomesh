import { useState } from 'react';
import { ApiError, quietRoute, QuietRoute, SensitivityLevel, TravelMode } from '../api';
import { t, tk, useI18n } from '../i18n';
import type { LatLngPoint } from './NoiseMap';
import RouteComparison from './RouteComparison';

export type RoutePickTarget = 'from' | 'to';

type Props = {
  from: LatLngPoint | null;
  to: LatLngPoint | null;
  route: QuietRoute | null;
  /** Włącza wskazywanie punktu na mapie (kliknięcie). */
  onPick: (target: RoutePickTarget) => void;
  onRoute: (route: QuietRoute | null) => void;
  onClear: () => void;
};

const MODE_OPTIONS: { value: TravelMode; label: string }[] = [
  { value: 'walk', label: tk('Pieszo') },
  { value: 'bike', label: tk('Rowerem') },
];

const SENSITIVITY_OPTIONS: { value: SensitivityLevel; label: string }[] = [
  { value: 'low', label: tk('Niska') },
  { value: 'medium', label: tk('Średnia') },
  { value: 'high', label: tk('Wysoka') },
];

// Limit objazdu: o ile cicha trasa może być dłuższa od najkrótszej (null = bez limitu)
const DETOUR_OPTIONS: { value: number | null; label: string }[] = [
  { value: 0.25, label: '+25%' },
  { value: 0.5, label: '+50%' },
  { value: 1, label: '+100%' },
  { value: null, label: tk('bez limitu') },
];

function errorText(err: unknown, mode: TravelMode): string {
  if (err instanceof ApiError) {
    if (err.status === 400) return t('Jeden z punktów jest zbyt daleko od dróg. Wskaż miejsce bliżej ulic lub ścieżek.');
    if (err.status === 404)
      return mode === 'bike'
        ? t('Nie znaleziono trasy rowerowej między tymi punktami.')
        : t('Nie znaleziono trasy pieszej między tymi punktami.');
    if (err.status === 503)
      return mode === 'bike'
        ? t('Brak danych o drogach rowerowych — trzeba ponownie zaimportować drogi (npm run import:osm).')
        : t('Dane o drogach nie zostały jeszcze zaimportowane.');
  }
  return t('Nie udało się wyznaczyć trasy. Spróbuj ponownie.');
}

const label = (p: LatLngPoint | null) => (p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : t('nie wybrano'));

/** Planowanie trasy: punkty A i B wskazuje się na mapie; wynik (dystans, czas) pokazujemy tutaj, a linię na mapie. */
export default function RoutePlanner({ from, to, route, onPick, onRoute, onClear }: Props) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  // trzymamy błąd (i tryb, którego dotyczył), a nie tekst — komunikat tłumaczy się przy wyświetlaniu
  const [error, setError] = useState<{ err: unknown; mode: TravelMode } | null>(null);
  const [mode, setMode] = useState<TravelMode>('walk');
  // domyślnie średnia wrażliwość i limit objazdu +50%
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>('medium');
  const [maxDetour, setMaxDetour] = useState<number | null>(0.5);

  const compute = async () => {
    if (!from || !to) return;
    setBusy(true);
    setError(null);
    try {
      onRoute(await quietRoute(from, to, sensitivity, maxDetour, mode));
    } catch (e) {
      onRoute(null);
      setError({ err: e, mode });
    } finally {
      setBusy(false);
    }
  };

  const point = (name: string, value: LatLngPoint | null, target: RoutePickTarget) => (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500">{name}</div>
        <div className="whitespace-nowrap text-sm">{label(value)}</div>
      </div>
      <button
        type="button"
        onClick={() => onPick(target)}
        className="whitespace-nowrap rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50"
      >
        {value ? t('Zmień') : t('Wskaż na mapie')}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <div className="text-xs font-medium text-slate-500">{t('Sposób poruszania się')}</div>
        <div className="mt-1 flex gap-1">
          {MODE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setMode(o.value)}
              aria-pressed={mode === o.value}
              className={`flex-1 whitespace-nowrap rounded border px-3 py-1 text-sm ${
                mode === o.value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t(o.label)}
            </button>
          ))}
        </div>
      </div>

      {point(t('Start (A)'), from, 'from')}
      {point(t('Cel (B)'), to, 'to')}

      <div>
        <div className="text-xs font-medium text-slate-500">{t('Wrażliwość na hałas')}</div>
        <div className="mt-1 flex gap-1">
          {SENSITIVITY_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setSensitivity(o.value)}
              aria-pressed={sensitivity === o.value}
              className={`flex-1 whitespace-nowrap rounded border px-3 py-1 text-sm ${
                sensitivity === o.value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t(o.label)}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="text-xs font-medium text-slate-500">{t('Maksymalny objazd')}</span>
        <select
          value={maxDetour === null ? 'none' : String(maxDetour)}
          onChange={(e) => setMaxDetour(e.target.value === 'none' ? null : Number(e.target.value))}
          className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
        >
          {DETOUR_OPTIONS.map((o) => (
            <option key={String(o.value)} value={o.value === null ? 'none' : String(o.value)}>
              {t(o.label)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={compute}
          disabled={!from || !to || busy}
          className="flex-1 whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? t('Liczę…') : t('Wyznacz trasę')}
        </button>
        {(from || to || route) && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              onClear();
            }}
            className="whitespace-nowrap rounded border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50"
          >
            {t('Wyczyść')}
          </button>
        )}
      </div>

      {error !== null && <p className="text-sm text-red-600">{errorText(error.err, error.mode)}</p>}

      {route && <RouteComparison route={route} />}
    </div>
  );
}
