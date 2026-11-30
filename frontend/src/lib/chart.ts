import type { HourlyPoint } from '../api';

export type ChartRow = { label: string } & Record<string, number | string>;

const labelFormat = new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/**
 * Przekształca punkty "godzina × czujnik" na wiersze wykresu (po jednym na godzinę).
 *  - wszystkie czujniki: jedna linia na czujnik (średni hałas),
 *  - jeden czujnik: dwie linie — średni i maksymalny hałas.
 */
export function pivotHourly(points: HourlyPoint[], sensorId: number | null): { rows: ChartRow[]; series: string[] } {
  const selected = sensorId === null ? points : points.filter((p) => p.sensorId === sensorId);
  const byHour = new Map<string, ChartRow>();
  const series = new Set<string>();

  for (const p of selected) {
    const row = byHour.get(p.hour) ?? { label: labelFormat.format(new Date(p.hour)) };
    if (sensorId === null) {
      row[p.sensorName] = p.avgDb;
      series.add(p.sensorName);
    } else {
      row['Średni'] = p.avgDb;
      row['Maksymalny'] = p.maxDb;
      series.add('Średni');
      series.add('Maksymalny');
    }
    byHour.set(p.hour, row);
  }
  return { rows: [...byHour.values()], series: [...series] };
}
