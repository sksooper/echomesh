import { currentLang } from './i18n';

// Adres API z zmiennej środowiskowej Vite (prefiks VITE_ jest wymagany, żeby trafiła do przeglądarki)
const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type Health = {
  status: 'ok' | 'degraded';
  db: { up: boolean; postgis?: string; pgrouting?: string | null };
};

export type Role = 'resident' | 'analyst' | 'admin';

export type User = { id: number; name: string; email: string; role: Role; createdAt: string };

export type AuthResult = { token: string; user: User };

export type ReportStatus = 'incident' | 'planned' | 'needs_info';
export type ReviewStatus = 'none' | 'pending' | 'approved' | 'rejected';

/** Odpowiedź chatbota na zgłoszenie hałasu. */
export type ReportResult = {
  id: number;
  status: ReportStatus;
  reviewStatus: ReviewStatus;
  reply: string;
  tips: string[];
  matchedEvent: { id: number; title: string } | null;
  /** Plan ochrony przed hałasem z bazy wiedzy (null, gdy treść nie opisuje hałasu). */
  protection: ProtectionPlan | null;
};

/** Środek ochrony, który kalkulator przelicza na decybele. */
export type Measure = 'window' | 'room' | 'earplugs' | 'whiteNoise';
export type Horizon = 'now' | 'tonight' | 'recurring';

/** Plan ochrony przed hałasem (RAG: wpisy bazy wiedzy ułożone w kroki przez LLM albo reguły). */
export type ProtectionPlan = {
  outdoorDb: number;
  level: { kind: 'sensor'; sensorName: string; distanceM: number } | { kind: 'typical' };
  setting: 'outdoor' | 'indoor' | null;
  night: boolean;
  event: { title: string; endsAt: string } | null;
  steps: { horizon: Horizon; text: string; sources: string[] }[];
  sources: { id: string; title: string; source: string }[];
  measures: Measure[];
  composedBy: 'llm' | 'rules';
};

/** Wpis bazy wiedzy z ocenami użytkowników (panel administratora). */
export type KbEntry = {
  id: string;
  horizon: Horizon;
  noiseTypes: string[];
  title: string;
  source: string;
  helpful: number;
  notHelpful: number;
};

/** Rozkład jazdy (GTFS): okres ważności; expired = po terminie, liczymy "typowy tydzień". */
export type TransitFeed = { validFrom: string | null; validTo: string | null; importedAt: string; expired: boolean };

export type TransitMode = 'tram' | 'bus';

/** Przystanek komunikacji miejskiej. */
export type TransitStop = { id: string; code: string; name: string; lat: number; lng: number };

/** Najbliższe odjazdy z przystanku i hałas przy nim. */
export type StopDepartures = {
  stop: TransitStop;
  departures: { route: string; mode: TransitMode; headsign: string; time: string; inMin: number }[];
  noise: {
    transitDb: number | null;
    vehiclesPerHour: number;
    sensor: { name: string; db: number; distanceM: number } | null;
  };
  feed: TransitFeed | null;
};

/** Odcinek trasy między przystankami: liczba przejazdów, 3 typy dni × 24 godziny (null = brak pojazdów tego rodzaju). */
export type TransitSegment = { id: number; coords: [number, number][]; tram: number[] | null; bus: number[] | null };

export type RoutePoint = { lat: number; lng: number };

export type SensitivityLevel = 'low' | 'medium' | 'high';

/** Jeden wariant trasy: punkty jako pary [szerokość, długość], dystans (m), czas (min) i hałas na trasie (dB). */
export type RouteLeg = {
  coordinates: [number, number][];
  distanceM: number;
  durationMin: number;
  avgDb: number | null;
  maxDb: number | null;
};

/** Sposób poruszania się: pieszo albo rowerem. */
export type TravelMode = 'walk' | 'bike';

/** Cicha trasa i najkrótsza do porównania. */
export type QuietRoute = {
  mode: TravelMode;
  sensitivity: SensitivityLevel;
  /** Wrażliwość użyta ostatecznie (0 = limit objazdu nie pozwolił na cichszą trasę). */
  sensitivityUsed: number;
  maxDetour: number | null;
  /** Limit objazdu zmusił do zmniejszenia wrażliwości na hałas. */
  detourLimited: boolean;
  quiet: RouteLeg;
  direct: RouteLeg;
};

/** Wskaźniki do kart KPI (analityk / administrator). */
export type Kpi = {
  hours: number;
  avgDb: number | null;
  sensorsOnline: number;
  sensorsTotal: number;
  anomalies: number;
  peakHour: { hour: number; avgDb: number } | null;
};

/** Średnia godzinowa hałasu jednego czujnika. */
export type HourlyPoint = { hour: string; sensorId: number; sensorName: string; avgDb: number; maxDb: number; count: number };

export type SensorStatus = 'active' | 'inactive' | 'maintenance';

export type Sensor = {
  id: number;
  name: string;
  status: SensorStatus;
  lat: number;
  lng: number;
  dbLevel: number | null; // ostatni odczyt
  lastReadingAt: string | null; // ISO
  stale: boolean; // odczyt nieaktualny (> 60 min) lub brak
};

export type AlertItem = {
  id: number;
  sensorId: number | null; // null: alert ze zgłoszenia mieszkańca (bez czujnika)
  sensorName: string | null;
  level: number | null;
  description: string;
  source: 'measurement' | 'report';
  reportId: number | null;
  lat: number | null;
  lng: number | null;
  createdAt: string; // ISO
};

export type AlertQuery = {
  hours?: number;
  minDb?: number;
  sensorId?: number;
  source?: 'measurement' | 'report';
  limit?: number;
};

/** Zgłoszenie widziane przez jego autora. */
export type MyReport = {
  id: number;
  message: string;
  status: ReportStatus;
  reviewStatus: ReviewStatus;
  createdAt: string;
  occurredAt: string;
  lat: number;
  lng: number;
  eventTitle: string | null;
  noiseType: string | null;
};

/** Pozycja kolejki moderacji (z treścią zgłoszenia — widzi ją tylko analityk / administrator). */
export type ModerationItem = {
  id: number;
  message: string;
  status: ReportStatus;
  reviewStatus: ReviewStatus;
  createdAt: string;
  occurredAt: string;
  lat: number;
  lng: number;
  userName: string;
  noiseType: string | null;
  setting: string | null;
  usedLlm: boolean;
};

export type CityEvent = {
  id: number;
  title: string;
  startTime: string; // ISO
  endTime: string; // ISO
  lat: number;
  lng: number;
  radiusM: number; // promień strefy wydarzenia
  active: boolean; // czy trwa w tej chwili
};

const TOKEN_KEY = 'echomesh.token';

/**
 * Token JWT trzymamy w localStorage, żeby przetrwał odświeżenie strony. Kompromis: token jest dostępny
 * dla skryptów na stronie, więc ważne jest unikanie XSS (React domyślnie escapuje treści).
 */
export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* np. tryb prywatny — sesja potrwa do odświeżenia */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignorujemy */
    }
  },
};

/** Błąd odpowiedzi HTTP z kodem statusu — UI wybiera po nim komunikat dla użytkownika. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Wywoływane, gdy serwer odrzuci token (wygasł / konto usunięte) — AuthProvider wylogowuje wtedy użytkownika
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};

// NestJS zwraca { message: string | string[] } — wyciągamy z tego tekst
async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return Array.isArray(body.message) ? body.message.join(', ') : String(body.message ?? res.statusText);
  } catch {
    return res.statusText;
  }
}

/** Nagłówki wspólne dla wszystkich zapytań: token i język interfejsu (backend odpowiada w tym języku). */
function commonHeaders(token: string | null): Record<string, string> {
  return { 'Accept-Language': currentLang(), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** Jedno miejsce na fetch: dokleja token i język, zamienia błędy HTTP na ApiError i obsługuje 204 (brak treści). */
async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...commonHeaders(token),
      ...init.headers,
    },
  });
  if (!res.ok) {
    // 401 z tokenem = sesja nieważna. (Zła próba logowania idzie bez tokenu, więc nie wylogowuje.)
    if (res.status === 401 && token) {
      tokenStore.clear();
      onUnauthorized?.();
    }
    throw new ApiError(res.status, await errorMessage(res));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const getHealth = () => req<Health>('/health');
export const getSensors = () => req<Sensor[]>('/sensors');

export function getAlerts(q: AlertQuery = {}) {
  const params = new URLSearchParams();
  // pomijamy nieustawione filtry, żeby nie wysyłać "minDb=undefined"
  Object.entries(q).forEach(([k, v]) => v !== undefined && params.set(k, String(v)));
  return req<AlertItem[]>(`/alerts?${params}`);
}

// domyślnie backend zwraca trwające i zaplanowane wydarzenia (scope=current)
// scope: current = trwające i zaplanowane (mapa), all = także zakończone (administracja)
export const getEvents = (scope: 'current' | 'all' = 'current') => req<CityEvent[]>(`/city-events?scope=${scope}`);

export type EventInput = { title: string; startTime: string; endTime: string; lat: number; lng: number };
export const createEvent = (e: EventInput) => req<CityEvent>('/city-events', { method: 'POST', body: JSON.stringify(e) });
export const updateEvent = (id: number, e: Partial<EventInput>) =>
  req<CityEvent>(`/city-events/${id}`, { method: 'PATCH', body: JSON.stringify(e) });
export const deleteEvent = (id: number) => req<void>(`/city-events/${id}`, { method: 'DELETE' });

/** Administracja: status czujnika oraz użytkownicy i role (tylko administrator). */
export const setSensorStatus = (id: number, status: SensorStatus) =>
  req<Sensor>(`/sensors/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
export const getUsers = () => req<User[]>('/users');
export const setUserRole = (id: number, role: Role) =>
  req<User>(`/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });

export const login = (email: string, password: string) =>
  req<AuthResult>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });

export const register = (name: string, email: string, password: string) =>
  req<AuthResult>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });

/** Kim jestem według serwera (przywracanie sesji po odświeżeniu strony). */
export const getMe = () => req<User>('/auth/me');

/** Zmiana własnego hasła: odpowiedź zawiera nowy token (wszystkie wcześniejsze przestają działać). */
export const changePassword = (currentPassword: string, newPassword: string) =>
  req<AuthResult>('/auth/password', { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) });

export const sendReport = (message: string, lat: number, lng: number) =>
  req<ReportResult>('/chat/report', { method: 'POST', body: JSON.stringify({ message, lat, lng }) });

export const sendPlanFeedback = (reportId: number, helpful: boolean, entryIds: string[]) =>
  req<{ ok: true }>('/protection/feedback', { method: 'POST', body: JSON.stringify({ reportId, helpful, entryIds }) });

export const getTransitStops = () => req<TransitStop[]>('/transit/stops');
export const getStopDepartures = (id: string) => req<StopDepartures>(`/transit/stops/${encodeURIComponent(id)}/departures`);
export const getTransitSegments = () => req<{ feed: TransitFeed | null; segments: TransitSegment[] }>('/transit/segments');

export const getKnowledgeBase = () => req<KbEntry[]>('/protection/kb');

export const getMyReports = () => req<MyReport[]>('/chat/reports/mine');

/** Kolejka moderacji: analityk i administrator. */
export const getPendingReports = () => req<ModerationItem[]>('/chat/reports?review=pending');

export const reviewReport = (id: number, decision: 'approved' | 'rejected') =>
  req<{ id: number; reviewStatus: ReviewStatus }>(`/chat/reports/${id}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ decision }),
  });

/** maxDetour: 0.5 = trasa może być o 50% dłuższa niż najkrótsza; null = bez limitu. */
export const quietRoute = (
  from: RoutePoint,
  to: RoutePoint,
  sensitivity: SensitivityLevel,
  maxDetour: number | null,
  mode: TravelMode = 'walk',
) => req<QuietRoute>('/routes/quiet', { method: 'POST', body: JSON.stringify({ mode, from, to, sensitivity, maxDetour }) });

export const getKpi = (hours: number) => req<Kpi>(`/stats/kpi?hours=${hours}`);
export const getHourly = (hours: number) => req<HourlyPoint[]>(`/stats/hourly?hours=${hours}`);

/** Pobiera raport CSV (z tokenem) i zapisuje go jako plik — zwykły link nie wyśle nagłówka Authorization. */
export async function downloadReport(hours: number): Promise<void> {
  const token = tokenStore.get();
  const res = await fetch(`${API}/stats/export?hours=${hours}`, { headers: commonHeaders(token) });
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'echomesh-raport.csv';
  link.click();
  URL.revokeObjectURL(url);
}
