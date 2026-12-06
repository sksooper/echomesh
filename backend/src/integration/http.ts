/*
 * Wspólne narzędzia testów integracyjnych. Testy integracyjne rozmawiają z PRAWDZIWYM, działającym backendem przez HTTP
 * (a backend z prawdziwą bazą PostGIS / pgRouting) — w odróżnieniu od testów jednostkowych, które sprawdzają pojedyncze
 * funkcje bez sieci i bazy. Używamy wbudowanego w Node 20 `fetch`, więc nie potrzeba żadnych nowych zależności.
 *
 * Uruchomienie:  docker compose exec backend npm run test:int   (adres API można zmienić zmienną API_URL)
 */

export const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export interface ApiResponse<T = any> {
  status: number;
  /** Treść odpowiedzi: obiekt z JSON-a albo surowy tekst (np. CSV). */
  body: T;
  text: string;
  headers: Headers;
}

/**
 * Jedno wywołanie API. Nie rzuca wyjątków przy kodach 4xx/5xx — testy sprawdzają kod odpowiedzi same.
 * `lang` ustawia nagłówek Accept-Language (pl / en / uk), tak jak robi to frontend.
 */
export async function api<T = any>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; lang?: string } = {},
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.lang) headers['Accept-Language'] = opts.lang;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // odpowiedź nie jest JSON-em (np. eksport CSV) — zostaje tekst
  }
  return { status: res.status, body, text, headers: res.headers };
}

/** Konta demonstracyjne tworzone przy SEED_DEMO_USERS=true (users.service.ts). */
export const DEMO = {
  resident: { email: 'mieszkaniec@echomesh.test', password: 'Mieszkaniec123!' },
  analyst: { email: 'analityk@echomesh.test', password: 'Analityk123!' },
  admin: { email: 'admin@echomesh.test', password: 'Admin123!' },
};

export async function login(email: string, password: string): Promise<string> {
  const res = await api<{ token: string }>('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200) {
    throw new Error(`Logowanie ${email} nie powiodło się (HTTP ${res.status}) — czy w .env jest SEED_DEMO_USERS=true?`);
  }
  return res.body.token;
}

/** Tokeny trzech kont demonstracyjnych (mieszkaniec, analityk, administrator). */
export async function demoTokens() {
  return {
    resident: await login(DEMO.resident.email, DEMO.resident.password),
    analyst: await login(DEMO.analyst.email, DEMO.analyst.password),
    admin: await login(DEMO.admin.email, DEMO.admin.password),
  };
}

/** Unikalny e-mail — każdy przebieg testów zakłada własne konta i nie koliduje z poprzednimi. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@echomesh.test`;
}

/** Rejestruje nowe konto mieszkańca i zwraca jego token oraz id. */
export async function registerUser(prefix: string): Promise<{ token: string; id: number; email: string }> {
  const email = uniqueEmail(prefix);
  const res = await api('POST', '/auth/register', { body: { name: `Test ${prefix}`, email, password: 'TestHaslo123!' } });
  if (res.status !== 201) throw new Error(`Rejestracja nie powiodła się (HTTP ${res.status}): ${res.text}`);
  return { token: res.body.token, id: res.body.user.id, email };
}

/** Data w formacie ISO przesunięta o podaną liczbę godzin względem teraz. */
export function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}
