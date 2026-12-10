/*
 * Testy integracyjne: stan serwera, rejestracja, logowanie, tokeny i role.
 * Sprawdzają to, czego testy jednostkowe nie widzą: globalne guardy NestJS, walidację DTO i zapytania do bazy razem.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, DEMO, demoTokens, registerUser, uniqueEmail } from './http';

describe('Serwer i baza danych', () => {
  it('GET /health: API działa, PostGIS i pgRouting są zainstalowane', async () => {
    const res = await api('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.db.up, true);
    assert.ok(res.body.db.postgis, 'brak wersji PostGIS');
    assert.ok(res.body.db.pgrouting, 'brak rozszerzenia pgRouting');
  });
});

describe('Rejestracja i logowanie', () => {
  it('rejestracja tworzy zawsze konto mieszkańca — nawet gdy ktoś dopisze "role" do żądania', async () => {
    const email = uniqueEmail('rejestracja');
    // whitelist w ValidationPipe usuwa nieznane pola, więc próba nadania sobie roli admina nic nie daje
    const res = await api('POST', '/auth/register', {
      body: { name: 'Nowy Użytkownik', email, password: 'TestHaslo123!', role: 'admin' },
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    assert.equal(res.body.user.role, 'resident');
    assert.equal(res.body.user.passwordHash, undefined, 'skrót hasła nie może wyjść poza backend');
  });

  it('ten sam e-mail drugi raz (inną wielkością liter) -> 409', async () => {
    const email = uniqueEmail('duplikat');
    const body = { name: 'Duplikat', email, password: 'TestHaslo123!' };
    assert.equal((await api('POST', '/auth/register', { body })).status, 201);
    const again = await api('POST', '/auth/register', { body: { ...body, email: email.toUpperCase() } });
    assert.equal(again.status, 409);
  });

  it('za krótkie hasło lub zły e-mail -> 400', async () => {
    const short = await api('POST', '/auth/register', { body: { name: 'X', email: uniqueEmail('krotkie'), password: '123' } });
    assert.equal(short.status, 400);
    const badEmail = await api('POST', '/auth/register', { body: { name: 'X', email: 'to-nie-email', password: 'TestHaslo123!' } });
    assert.equal(badEmail.status, 400);
  });

  it('logowanie kont demonstracyjnych zwraca token i właściwą rolę', async () => {
    const expected = { resident: 'resident', analyst: 'analyst', admin: 'admin' } as const;
    for (const [key, account] of Object.entries(DEMO)) {
      const res = await api('POST', '/auth/login', { body: account });
      assert.equal(res.status, 200, `logowanie ${account.email}`);
      assert.equal(res.body.user.role, expected[key as keyof typeof expected]);
    }
  });

  it('błędne hasło -> 401 (bez zdradzania, czy konto istnieje)', async () => {
    // własne konto, a nie demonstracyjne: nieudane logowania liczy blokada (10 na 15 min) i nie chcemy jej zbliżać
    const user = await registerUser('haslo');
    const wrong = await api('POST', '/auth/login', { body: { email: user.email, password: 'zle-haslo' } });
    const missing = await api('POST', '/auth/login', { body: { email: uniqueEmail('brak'), password: 'zle-haslo' } });
    assert.equal(wrong.status, 401);
    assert.equal(missing.status, 401);
    assert.equal(wrong.body.message, missing.body.message, 'komunikat musi być ten sam');
  });
});

describe('Tokeny i uprawnienia', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  before(async () => {
    t = await demoTokens();
  });

  it('bez tokenu lub z podrobionym tokenem -> 401', async () => {
    assert.equal((await api('GET', '/sensors')).status, 401);
    assert.equal((await api('GET', '/sensors', { token: 'abc.def.ghi' })).status, 401);
    // poprawny token z podmienionym podpisem
    const forged = t.resident.slice(0, t.resident.lastIndexOf('.') + 1) + 'podrobiony';
    assert.equal((await api('GET', '/auth/me', { token: forged })).status, 401);
  });

  it('GET /auth/me zwraca właściciela tokenu', async () => {
    const res = await api('GET', '/auth/me', { token: t.analyst });
    assert.equal(res.status, 200);
    assert.equal(res.body.email, DEMO.analyst.email);
  });

  it('role dziedziczą się: mieszkaniec < analityk < administrator', async () => {
    assert.equal((await api('GET', '/stats/kpi', { token: t.resident })).status, 403);
    assert.equal((await api('GET', '/stats/kpi', { token: t.analyst })).status, 200);
    assert.equal((await api('GET', '/stats/kpi', { token: t.admin })).status, 200);
    assert.equal((await api('GET', '/users', { token: t.analyst })).status, 403);
    assert.equal((await api('GET', '/users', { token: t.admin })).status, 200);
  });

  it('administrator nie może zmienić własnej roli -> 400', async () => {
    const me = await api('GET', '/auth/me', { token: t.admin });
    const res = await api('PATCH', `/users/${me.body.id}/role`, { token: t.admin, body: { role: 'resident' } });
    assert.equal(res.status, 400);
  });

  it('zmiana roli działa od razu, bez ponownego logowania (AuthGuard czyta użytkownika z bazy)', async () => {
    const user = await registerUser('awans');
    assert.equal((await api('GET', '/stats/kpi', { token: user.token })).status, 403);

    const promote = await api('PATCH', `/users/${user.id}/role`, { token: t.admin, body: { role: 'analyst' } });
    assert.equal(promote.status, 200);
    assert.equal(promote.body.role, 'analyst');
    // ten sam (stary) token — a uprawnienia już nowe
    assert.equal((await api('GET', '/stats/kpi', { token: user.token })).status, 200);

    const bad = await api('PATCH', `/users/${user.id}/role`, { token: t.admin, body: { role: 'superadmin' } });
    assert.equal(bad.status, 400);
  });
});

describe('Zmiana hasła', () => {
  it('wymaga obecnego hasła i unieważnia stare tokeny; nowy token z odpowiedzi działa', async () => {
    const user = await registerUser('haslo');
    const oldToken = user.token;

    const wrong = await api('PATCH', '/auth/password', {
      token: oldToken,
      body: { currentPassword: 'ZleHaslo123!', newPassword: 'NoweHaslo456!' },
    });
    assert.equal(wrong.status, 400); // 400, a nie 401 — sesja jest ważna, tylko obecne hasło się nie zgadza
    assert.equal((await api('PATCH', '/auth/password', { token: oldToken, body: { currentPassword: 'TestHaslo123!', newPassword: 'krotkie' } })).status, 400);

    const ok = await api('PATCH', '/auth/password', {
      token: oldToken,
      body: { currentPassword: 'TestHaslo123!', newPassword: 'NoweHaslo456!' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.id, user.id);

    assert.equal((await api('GET', '/auth/me', { token: oldToken })).status, 401, 'stary token nadal działa');
    assert.equal((await api('GET', '/auth/me', { token: ok.body.token })).status, 200, 'nowy token nie działa');
    assert.equal((await api('POST', '/auth/login', { body: { email: user.email, password: 'TestHaslo123!' } })).status, 401);
    assert.equal((await api('POST', '/auth/login', { body: { email: user.email, password: 'NoweHaslo456!' } })).status, 200);
  });

  it('bez tokenu -> 401', async () => {
    assert.equal((await api('PATCH', '/auth/password', { body: { currentPassword: 'a', newPassword: 'NoweHaslo456!' } })).status, 401);
  });
});
