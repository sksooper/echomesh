import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  CityEvent,
  createEvent,
  deleteEvent,
  EventInput,
  getEvents,
  getUsers,
  Role,
  Sensor,
  SensorStatus,
  setSensorStatus,
  setUserRole,
  updateEvent,
  User,
} from '../api';
import { useAuth } from '../auth';
import { tk, useI18n } from '../i18n';
import { SENSOR_STATUSES, sensorStatusLabel } from '../lib/sensors';
import { formatRange } from '../lib/time';
import { roleLabel } from '../lib/roles';
import KnowledgeBase from './KnowledgeBase';

const ROLES: Role[] = ['resident', 'analyst', 'admin'];

const select = 'rounded border border-slate-300 bg-white px-2 py-1 text-sm';
const input = 'w-full rounded border border-slate-300 px-3 py-1.5 text-sm';
const section = 'rounded-lg bg-white p-4 shadow ring-1 ring-slate-200';

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO -> wartość pola datetime-local ("2026-12-01T18:00", czas lokalny przeglądarki). */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY_FORM = { title: '', start: '', end: '', lat: '51.1079', lng: '17.0385' };

type Props = {
  sensors: Sensor[];
  /** Odświeża dane na mapie po zmianie (status czujnika, wydarzenia). */
  onChanged: () => void;
};

/** Panel administratora: status czujników, użytkownicy i role, baza wydarzeń miejskich. */
export default function AdminView({ sensors, onChanged }: Props) {
  const { user: me } = useAuth();
  const { t } = useI18n();
  const [users, setUsers] = useState<User[]>([]);
  const [events, setEvents] = useState<CityEvent[]>([]);
  // klucz komunikatu (tłumaczony przy wyświetlaniu, więc reaguje na zmianę języka)
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);

  const load = useCallback(() => {
    Promise.all([getUsers(), getEvents('all')])
      .then(([u, e]) => {
        setUsers(u);
        setEvents(e);
      })
      .catch(() => setError(tk('Nie udało się pobrać danych.')));
  }, []);
  useEffect(load, [load]);

  // wspólna obsługa błędów dla akcji administratora
  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setError(null);
    try {
      await action();
      after?.();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 400
          ? tk('Sprawdź dane (np. koniec wydarzenia musi być po początku).')
          : tk('Operacja nie powiodła się.'),
      );
    }
  };

  const submitEvent = (e: FormEvent) => {
    e.preventDefault();
    const body: EventInput = {
      title: form.title.trim(),
      startTime: new Date(form.start).toISOString(),
      endTime: new Date(form.end).toISOString(),
      lat: Number(form.lat),
      lng: Number(form.lng),
    };
    void run(
      () => (editingId === null ? createEvent(body) : updateEvent(editingId, body)),
      () => {
        setForm(EMPTY_FORM);
        setEditingId(null);
        load();
        onChanged();
      },
    );
  };

  const startEdit = (ev: CityEvent) => {
    setEditingId(ev.id);
    setForm({ title: ev.title, start: toLocalInput(ev.startTime), end: toLocalInput(ev.endTime), lat: String(ev.lat), lng: String(ev.lng) });
  };

  const field = (label: string, key: keyof typeof EMPTY_FORM, type = 'text') => (
    <label className="block text-sm">
      <span className="mb-1 block whitespace-nowrap text-xs text-slate-500">{label}</span>
      <input
        className={input}
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        required
      />
    </label>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <h2 className="whitespace-nowrap text-lg font-semibold">{t('Administracja')}</h2>
      {error && <p className="text-sm text-red-600">{t(error)}</p>}

      <section className={section}>
        <h3 className="mb-3 font-medium">{t('Czujniki')}</h3>
        <ul className="divide-y">
          {sensors.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="whitespace-nowrap font-medium">{s.name}</span>
              <select
                className={select}
                value={s.status}
                onChange={(e) => void run(() => setSensorStatus(s.id, e.target.value as SensorStatus), onChanged)}
              >
                {SENSOR_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {sensorStatusLabel(st)}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </section>

      <section className={section}>
        <h3 className="mb-3 font-medium">{t('Użytkownicy i role')}</h3>
        <ul className="divide-y">
          {users.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{u.name}</span>
                <span className="block truncate text-xs text-slate-500">{u.email}</span>
              </span>
              <select
                className={select}
                value={u.role}
                disabled={u.id === me?.id} // własnej roli nie można zmienić (backend też tego pilnuje)
                onChange={(e) => void run(() => setUserRole(u.id, e.target.value as Role), load)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </section>

      <section className={section}>
        <h3 className="mb-3 font-medium">{t('Wydarzenia miejskie')}</h3>
        <form onSubmit={submitEvent} className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">{field(t('Nazwa wydarzenia'), 'title')}</div>
          {field(t('Początek'), 'start', 'datetime-local')}
          {field(t('Koniec'), 'end', 'datetime-local')}
          {field(t('Szerokość geograficzna'), 'lat', 'number')}
          {field(t('Długość geograficzna'), 'lng', 'number')}
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" className="whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
              {editingId === null ? t('Dodaj wydarzenie') : t('Zapisz zmiany')}
            </button>
            {editingId !== null && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="whitespace-nowrap rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50"
              >
                {t('Anuluj')}
              </button>
            )}
          </div>
        </form>

        <ul className="divide-y">
          {events.length === 0 && <li className="py-2 text-sm text-slate-500">{t('Brak wydarzeń.')}</li>}
          {events.map((ev) => (
            <li key={ev.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{ev.title}</span>
                <span className="block whitespace-nowrap text-xs text-slate-500">{formatRange(ev.startTime, ev.endTime)}</span>
              </span>
              <span className="flex gap-2">
                <button type="button" onClick={() => startEdit(ev)} className="whitespace-nowrap rounded border border-slate-300 px-3 py-1 hover:bg-slate-50">
                  {t('Edytuj')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(t('Usunąć wydarzenie „{title}”?', { title: ev.title }))) void run(() => deleteEvent(ev.id), () => { load(); onChanged(); });
                  }}
                  className="whitespace-nowrap rounded border border-red-300 px-3 py-1 text-red-700 hover:bg-red-50"
                >
                  {t('Usuń')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <KnowledgeBase className={section} />
    </div>
  );
}
