import type { QuietRoute, RouteLeg } from '../api';
import { formatDistance, formatDuration } from '../lib/format';
import { isSameRoute } from '../lib/route';

const db = (value: number | null) => (value === null ? '—' : `${value.toFixed(1).replace('.', ',')} dB`);

/** Porównanie cichej i najkrótszej trasy: dystans, czas oraz średni i maksymalny hałas. */
export default function RouteComparison({ route }: { route: QuietRoute }) {
  const { quiet, direct } = route;
  const same = isSameRoute(route);

  const extraM = quiet.distanceM - direct.distanceM;
  const extraPct = direct.distanceM > 0 ? Math.round((extraM / direct.distanceM) * 100) : 0;
  const dbDelta = quiet.avgDb !== null && direct.avgDb !== null ? Math.round((quiet.avgDb - direct.avgDb) * 10) / 10 : null;

  const detourLabel = route.maxDetour === null ? null : `+${Math.round(route.maxDetour * 100)}%`;

  const rows: { label: string; pick: (leg: RouteLeg) => string }[] = [
    { label: 'Dystans', pick: (l) => formatDistance(l.distanceM) },
    { label: 'Czas', pick: (l) => `ok. ${formatDuration(l.durationMin)}` },
    { label: 'Średni hałas', pick: (l) => db(l.avgDb) },
    { label: 'Maks. hałas', pick: (l) => db(l.maxDb) },
  ];

  return (
    <div className="space-y-3 rounded-lg bg-white p-4 shadow ring-1 ring-slate-200">
      {same ? (
        <p className="text-sm font-medium">Najkrótsza trasa jest jednocześnie najcichsza.</p>
      ) : (
        <p className="text-sm">
          Cicha trasa jest o <span className="font-semibold">{formatDistance(extraM)}</span> (+{extraPct}%) dłuższa
          {dbDelta !== null && dbDelta < 0 ? (
            <>
              {' '}
              i średnio o <span className="font-semibold">{db(Math.abs(dbDelta))}</span> cichsza.
            </>
          ) : (
            '.'
          )}
        </p>
      )}

      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="font-medium" />
            <th className="whitespace-nowrap font-medium">
              <span className="mr-1 inline-block h-0 w-4 border-t-4 border-blue-600 align-middle" />
              {same ? 'Trasa' : 'Cicha'}
            </th>
            {!same && (
              <th className="whitespace-nowrap font-medium">
                <span className="mr-1 inline-block h-0 w-4 border-t-4 border-dashed border-slate-500 align-middle" />
                Najkrótsza
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t">
              <td className="whitespace-nowrap py-1.5 pr-2 text-slate-500">{r.label}</td>
              <td className="whitespace-nowrap py-1.5 pr-2 font-medium">{r.pick(quiet)}</td>
              {!same && <td className="whitespace-nowrap py-1.5">{r.pick(direct)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {route.detourLimited && (
        <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {route.sensitivityUsed === 0
            ? `Limit objazdu${detourLabel ? ` (${detourLabel})` : ''} nie pozwala na cichszą trasę — pokazano najkrótszą.`
            : `Limit objazdu${detourLabel ? ` (${detourLabel})` : ''} zmniejszył wrażliwość na hałas, aby trasa nie była zbyt długa.`}
        </p>
      )}
    </div>
  );
}
