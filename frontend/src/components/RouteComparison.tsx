import type { QuietRoute, RouteLeg } from '../api';
import { useI18n } from '../i18n';
import { formatDb, formatDistance, formatDuration } from '../lib/format';
import { isSameRoute } from '../lib/route';

/** Porównanie cichej i najkrótszej trasy: dystans, czas oraz średni i maksymalny hałas. */
export default function RouteComparison({ route }: { route: QuietRoute }) {
  const { t, tx } = useI18n();
  const { quiet, direct } = route;
  const same = isSameRoute(route);

  const extraM = quiet.distanceM - direct.distanceM;
  const extraPct = direct.distanceM > 0 ? Math.round((extraM / direct.distanceM) * 100) : 0;
  const dbDelta = quiet.avgDb !== null && direct.avgDb !== null ? Math.round((quiet.avgDb - direct.avgDb) * 10) / 10 : null;

  const detourLabel = route.maxDetour === null ? null : `+${Math.round(route.maxDetour * 100)}%`;

  const rows: { label: string; pick: (leg: RouteLeg) => string }[] = [
    { label: t('Dystans'), pick: (l) => formatDistance(l.distanceM) },
    { label: t('Czas'), pick: (l) => t('ok. {time}', { time: formatDuration(l.durationMin) }) },
    { label: t('Średni hałas'), pick: (l) => formatDb(l.avgDb) },
    { label: t('Maks. hałas'), pick: (l) => formatDb(l.maxDb) },
  ];

  return (
    <div className="space-y-3 rounded-lg bg-white p-4 shadow ring-1 ring-slate-200">
      {/* tryb, którym policzono trasę (po zmianie przełącznika wynik zostaje, dopóki nie wyznaczymy nowej) */}
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{route.mode === 'bike' ? t('Rowerem') : t('Pieszo')}</div>
      {same ? (
        <p className="text-sm font-medium">{t('Najkrótsza trasa jest jednocześnie najcichsza.')}</p>
      ) : (
        // całe zdania jako klucze (tx) — tłumacz może ustawić słowa w naturalnej kolejności swojego języka
        <p className="text-sm">
          {dbDelta !== null && dbDelta < 0
            ? tx('Cicha trasa jest o {distance} (+{pct}%) dłuższa i średnio o {db} cichsza.', {
                distance: <span className="font-semibold">{formatDistance(extraM)}</span>,
                pct: extraPct,
                db: <span className="font-semibold">{formatDb(Math.abs(dbDelta))}</span>,
              })
            : tx('Cicha trasa jest o {distance} (+{pct}%) dłuższa.', {
                distance: <span className="font-semibold">{formatDistance(extraM)}</span>,
                pct: extraPct,
              })}
        </p>
      )}

      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="font-medium" />
            <th className="whitespace-nowrap font-medium">
              <span className="mr-1 inline-block h-0 w-4 border-t-4 border-blue-600 align-middle" />
              {same ? t('Trasa') : t('Cicha')}
            </th>
            {!same && (
              <th className="whitespace-nowrap font-medium">
                <span className="mr-1 inline-block h-0 w-4 border-t-4 border-dashed border-slate-500 align-middle" />
                {t('Najkrótsza')}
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
            ? t('Limit objazdu ({limit}) nie pozwala na cichszą trasę — pokazano najkrótszą.', { limit: detourLabel ?? '—' })
            : t('Limit objazdu ({limit}) zmniejszył wrażliwość na hałas, aby trasa nie była zbyt długa.', { limit: detourLabel ?? '—' })}
        </p>
      )}
    </div>
  );
}
