/*
 * Testy integracyjne: wydarzenia miejskie, zgłoszenia przez chatbota i moderacja.
 * Pełna ścieżka „zgłoszenie -> kolejka moderacji -> zatwierdzenie -> alert na mapie” przechodzi tu przez prawdziwą bazę.
 * Chatbot działa bez klucza LLM (reguły), więc wynik jest powtarzalny także w CI.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, demoTokens, hoursFromNow, registerUser } from './http';

// Miejsca testowe z dala od wydarzeń demonstracyjnych (Rynek, Świdnicka, Hala Stulecia)
const EVENT_PLACE = { lat: 51.1200, lng: 17.0600 };
const QUIET_PLACE = { lat: 51.0850, lng: 17.0200 };

describe('Wydarzenia miejskie', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  before(async () => {
    t = await demoTokens();
  });

  it('każdy zalogowany widzi listę; dodawać może tylko administrator', async () => {
    assert.equal((await api('GET', '/city-events', { token: t.resident })).status, 200);
    const event = { title: 'Test uprawnień', startTime: hoursFromNow(-1), endTime: hoursFromNow(1), ...EVENT_PLACE };
    assert.equal((await api('POST', '/city-events', { token: t.resident, body: event })).status, 403);
    assert.equal((await api('POST', '/city-events', { token: t.analyst, body: event })).status, 403);
  });

  it('pełny cykl: dodanie -> widoczne jako trwające -> edycja -> usunięcie', async () => {
    const created = await api('POST', '/city-events', {
      token: t.admin,
      body: { title: 'Test integracyjny', startTime: hoursFromNow(-1), endTime: hoursFromNow(2), ...EVENT_PLACE },
    });
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.ok(id > 0);

    try {
      const active = await api('GET', '/city-events?scope=active', { token: t.resident });
      assert.ok(active.body.some((e: { id: number }) => e.id === id), 'wydarzenie nie jest widoczne jako trwające');

      const edited = await api('PATCH', `/city-events/${id}`, { token: t.admin, body: { title: 'Test po edycji' } });
      assert.equal(edited.status, 200);
      assert.equal(edited.body.title, 'Test po edycji');
    } finally {
      // sprzątamy zawsze, nawet gdy asercja wyżej zawiedzie
      assert.equal((await api('DELETE', `/city-events/${id}`, { token: t.admin })).status, 204);
    }
    assert.equal((await api('GET', `/city-events/${id}`, { token: t.resident })).status, 404);
  });

  it('koniec przed początkiem lub brak współrzędnych -> 400', async () => {
    const reversed = await api('POST', '/city-events', {
      token: t.admin,
      body: { title: 'Odwrócone', startTime: hoursFromNow(2), endTime: hoursFromNow(1), ...EVENT_PLACE },
    });
    assert.equal(reversed.status, 400);
    const noPlace = await api('POST', '/city-events', {
      token: t.admin,
      body: { title: 'Bez miejsca', startTime: hoursFromNow(1), endTime: hoursFromNow(2) },
    });
    assert.equal(noPlace.status, 400);
  });
});

describe('Chatbot i moderacja', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  // Każdy przebieg ma własnego mieszkańca: limit zgłoszeń na godzinę liczony jest per użytkownik
  let reporter: { token: string; id: number };
  before(async () => {
    t = await demoTokens();
    reporter = await registerUser('zglaszajacy');
  });

  it('zgłoszenie z dala od wydarzeń -> incydent czekający na moderację', async () => {
    const res = await api('POST', '/chat/report', {
      token: reporter.token,
      body: { message: 'Bardzo głośna muzyka z imprezy, nie da się spać', ...QUIET_PLACE },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'incident');
    assert.equal(res.body.reviewStatus, 'pending');
    assert.ok(res.body.reply, 'chatbot powinien odpowiedzieć');
    const reportId = res.body.id;

    // autor widzi je w „Moich zgłoszeniach”
    const mine = await api('GET', '/chat/reports/mine', { token: reporter.token });
    assert.ok(mine.body.some((r: { id: number }) => r.id === reportId));

    // kolejka moderacji: mieszkaniec nie ma dostępu, analityk widzi zgłoszenie
    assert.equal((await api('GET', '/chat/reports', { token: reporter.token })).status, 403);
    const queue = await api('GET', '/chat/reports?review=pending&limit=200', { token: t.analyst });
    assert.equal(queue.status, 200);
    assert.ok(queue.body.some((r: { id: number }) => r.id === reportId), 'zgłoszenia nie ma w kolejce');

    // zatwierdzenie -> alert na mapie, ale BEZ treści zgłoszenia (prywatność)
    const review = await api('PATCH', `/chat/reports/${reportId}/review`, { token: t.analyst, body: { decision: 'approved' } });
    assert.equal(review.status, 200);
    assert.equal(review.body.reviewStatus, 'approved');

    const alerts = await api('GET', '/alerts?source=report&hours=1&limit=200', { token: t.resident });
    const alert = alerts.body.find((a: { reportId: number }) => a.reportId === reportId);
    assert.ok(alert, 'brak alertu ze zgłoszenia');
    assert.ok(!String(alert.description).includes('nie da się spać'), 'alert nie może zawierać treści zgłoszenia');

    // druga decyzja w tej samej sprawie -> 409 (zgłoszenie nie czeka już na moderację)
    const again = await api('PATCH', `/chat/reports/${reportId}/review`, { token: t.analyst, body: { decision: 'rejected' } });
    assert.equal(again.status, 409);
  });

  it('zgłoszenie w strefie trwającego wydarzenia -> „zaplanowane”, bez moderacji', async () => {
    const created = await api('POST', '/city-events', {
      token: t.admin,
      body: { title: 'Test strefy wydarzenia', startTime: hoursFromNow(-2), endTime: hoursFromNow(2), ...EVENT_PLACE },
    });
    assert.equal(created.status, 201);
    try {
      const res = await api('POST', '/chat/report', {
        token: reporter.token,
        body: { message: 'Głośna muzyka i krzyki, bardzo przeszkadza', lat: EVENT_PLACE.lat + 0.0005, lng: EVENT_PLACE.lng },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.status, 'planned');
      assert.equal(res.body.reviewStatus, 'none');
      assert.equal(res.body.matchedEvent?.id, created.body.id);
    } finally {
      await api('DELETE', `/city-events/${created.body.id}`, { token: t.admin });
    }
  });

  it('odpowiedź i porady chatbota w języku interfejsu; opis alertu ze zgłoszenia też', async () => {
    const res = await api('POST', '/chat/report', {
      token: reporter.token,
      lang: 'uk',
      body: { message: 'Bardzo głośna muzyka za ścianą', ...QUIET_PLACE },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'incident');
    assert.match(res.body.reply, /^Дякую!/);
    assert.ok(res.body.tips.length > 0 && res.body.tips.every((tip: string) => /[А-Яа-яІіЇїЄє]/.test(tip)), 'porady po ukraińsku');

    await api('PATCH', `/chat/reports/${res.body.id}/review`, { token: t.analyst, body: { decision: 'approved' } });
    const alerts = await api('GET', '/alerts?source=report&hours=1&limit=200', { token: t.resident, lang: 'en' });
    const alert = alerts.body.find((a: { reportId: number }) => a.reportId === res.body.id);
    assert.equal(alert?.description, "Resident's report: loud music");
  });

  it('nieznane zgłoszenie -> 404, zła decyzja -> 400, za krótka wiadomość -> 400', async () => {
    assert.equal((await api('PATCH', '/chat/reports/99999999/review', { token: t.analyst, body: { decision: 'approved' } })).status, 404);
    assert.equal((await api('PATCH', '/chat/reports/1/review', { token: t.analyst, body: { decision: 'może' } })).status, 400);
    assert.equal((await api('POST', '/chat/report', { token: reporter.token, body: { message: 'a', ...QUIET_PLACE } })).status, 400);
  });
});
