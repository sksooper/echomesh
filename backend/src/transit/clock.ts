/** Czas we Wrocławiu (rozkład jazdy jest w czasie lokalnym, a serwer może działać w UTC). */
export interface LocalClock {
  /** Dzień tygodnia: 0 = poniedziałek … 6 = niedziela (jak bity maski dni w rozkładzie). */
  weekday: number;
  /** Minuty od północy. */
  minutes: number;
}

const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function warsawClock(date: Date): LocalClock {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { weekday: WEEKDAY.indexOf(get('weekday')), minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/** Typ dnia w statystyce kursów (jak w gtfs.ts): 0 = dzień roboczy, 1 = sobota, 2 = niedziela. */
export const dayType = (weekday: number) => (weekday === 5 ? 1 : weekday === 6 ? 2 : 0);
