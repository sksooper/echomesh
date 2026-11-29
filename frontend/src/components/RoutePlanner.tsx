import { useState } from 'react';
import { ApiError, quietRoute, QuietRoute, SensitivityLevel } from '../api';
import { formatDistance, formatDuration } from '../lib/format';
import type { LatLngPoint } from './NoiseMap';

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

const SENSITIVITY_OPTIONS: { value: SensitivityLevel; label: string }[] = [
  { value: 'low', label: 'Niska' },
  { value: 'medium', label: 'Średnia' },
  { value: 'high', label: 'Wysoka' },
];

// Limit objazdu: o ile cicha trasa może być dłuższa od najkrótszej (null = bez limitu)
const DETOUR_OPTIONS: { value: number | null; label: string }[] = [
  { value: 0.25, label: '+25%' },
  { value: 0.5, label: '+50%' },
  { value: 1, label: '+100%' },
  { value: null, label: 'bez limitu' },
];

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400) return 'Jeden z punktów jest zbyt daleko od dróg. Wskaż miejsce bliżej ulic lub ścieżek.';
    if (err.status === 404) return 'Nie znaleziono trasy pieszej między tymi punktami.';
    if (err.status === 503) return 'Dane o drogach nie zostały jeszcze zaimportowane.';
  }
  return 'Nie udało się wyznaczyć trasy. Spróbuj ponownie.';
}

const label = (p: LatLngPoint | null) => (p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : 'nie wybrano');

/** Planowanie trasy: punkty A i B wskazuje się na mapie; wynik (dystans, czas) pokazujemy tutaj, a linię na mapie. */
export default function RoutePlanner({ from, to, route, onPick, onRoute, onClear }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // domyślnie średnia wrażliwość i limit objazdu +50%
  const [sensitivity, setSensitivity] = useState<SensitivityLevel>('medium');
  const [maxDetour, setMaxDetour] = useState<number | null>(0.5);

  const compute = async () => {
    if (!from || !to) return;
    setBusy(true);
    setError(null);
    try {
      onRoute(await quietRoute(from, to, sensitivity, maxDetour));
    } catch (e) {
      onRoute(null);
      setError(errorText(e));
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
        {value ? 'Zmień' : 'Wskaż na mapie'}
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <div className="text-xs font-medium text-slate-500">Sposób poruszania się</div>
        <div className="mt-1 inline-block whitespace-nowrap rounded bg-slate-900 px-3 py-1 text-sm font-medium text-white">Pieszo</div>
      </div>

      {point('Start (A)', from, 'from')}
      {point('Cel (B)', to, 'to')}

      <div>
        <div className="text-xs font-medium text-slate-500">Wrażliwość na hałas</div>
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
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="text-xs font-medium text-slate-500">Maksymalny objazd</span>
        <select
          value={maxDetour === null ? 'none' : String(maxDetour)}
          onChange={(e) => setMaxDetour(e.target.value === 'none' ? null : Number(e.target.value))}
          className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
        >
          {DETOUR_OPTIONS.map((o) => (
            <option key={String(o.value)} value={o.value === null ? 'none' : String(o.value)}>
              {o.label}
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
          {busy ? 'Liczę…' : 'Wyznacz trasę'}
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
            Wyczyść
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {route && (
        <div className="rounded-lg bg-white p-4 shadow ring-1 ring-slate-200">
          <div className="text-xs font-medium text-slate-500">Cicha trasa piesza</div>
          <div className="mt-1 flex items-baseline gap-4 whitespace-nowrap">
            <span className="text-2xl font-semibold">{formatDistance(route.quiet.distanceM)}</span>
            <span className="text-slate-600">ok. {formatDuration(route.quiet.durationMin)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
