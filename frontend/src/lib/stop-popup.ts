import type { StopDepartures } from '../api';
import { formatNumber, t } from '../i18n';

/*
 * Treść okienka przystanku na mapie (Leaflet popup) budowana jako elementy DOM: nazwy przystanków i kierunków
 * pochodzą z zewnętrznego pliku GTFS, więc wstawiamy je przez textContent, nigdy jako HTML.
 */

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Okienko w trakcie ładowania albo z błędem. */
export function stopPopupMessage(name: string, message: string): HTMLElement {
  const root = el('div', 'min-w-[14rem] text-sm');
  root.append(el('div', 'font-semibold', name), el('div', 'mt-1 text-slate-500', message));
  return root;
}

export function stopPopup(data: StopDepartures): HTMLElement {
  const root = el('div', 'min-w-[14rem] max-w-[18rem] space-y-1.5 text-sm');
  root.append(el('div', 'font-semibold text-slate-900', `${data.stop.name} (${data.stop.code})`));

  // hałas: model z rozkładu (komunikacja w tej godzinie) + najbliższy czujnik, jeśli jest
  const noise = el('div', 'text-xs text-slate-600');
  noise.append(
    el(
      'div',
      '',
      data.noise.transitDb === null
        ? t('Komunikacja teraz: brak przejazdów')
        : t('Komunikacja teraz: ok. {db} dB ({n} przejazdów/h)', { db: formatNumber(data.noise.transitDb, 0), n: data.noise.vehiclesPerHour }),
    ),
  );
  if (data.noise.sensor) {
    noise.append(
      el('div', '', t('Czujnik „{name}” ({m} m): {db} dB', {
        name: data.noise.sensor.name,
        m: Math.round(data.noise.sensor.distanceM),
        db: formatNumber(data.noise.sensor.db, 1),
      })),
    );
  }
  root.append(noise);

  if (data.departures.length === 0) {
    root.append(el('div', 'text-slate-500', t('Brak odjazdów w ciągu 3 godzin.')));
  } else {
    const list = el('ul', 'divide-y');
    for (const d of data.departures) {
      const row = el('li', 'flex items-center gap-2 py-0.5');
      // tramwaj = czerwona plakietka, autobus = niebieska (jak oznaczenia MPK)
      row.append(
        el('span', `w-9 shrink-0 rounded px-1 text-center text-xs font-semibold text-white ${d.mode === 'tram' ? 'bg-red-600' : 'bg-blue-600'}`, d.route),
        el('span', 'min-w-0 flex-1 truncate', d.headsign),
        el('span', 'shrink-0 tabular-nums', d.time),
        el('span', 'w-14 shrink-0 text-right text-xs text-slate-500', d.inMin === 0 ? t('teraz') : t('za {m} min', { m: d.inMin })),
      );
      list.append(row);
    }
    root.append(list);
  }

  if (data.feed?.expired) {
    root.append(el('div', 'text-xs text-amber-700', t('Rozkład ważny do {date} — godziny mogą się różnić od aktualnych.', { date: data.feed.validTo ?? '?' })));
  }
  return root;
}
