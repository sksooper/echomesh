/*
 * Testy integracyjne: plan ochrony przed hałasem (RAG na bazie wiedzy) w odpowiedzi chatbota, oceny planu i lista
 * bazy wiedzy dla analityka. W CI nie ma klucza LLM, więc plan składają reguły — testy sprawdzają jednak tylko to,
 * co musi być prawdą w obu trybach (kroki z prawdziwymi źródłami, poziom hałasu, koniec wydarzenia).
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { api, demoTokens, hoursFromNow, registerUser } from './http';

// Inne miejsca niż w events-chat.int-test.ts, żeby testy nie wpływały na siebie
const QUIET_PLACE = { lat: 51.0800, lng: 17.0100 };
const EVENT_PLACE = { lat: 51.1250, lng: 17.0700 };

interface Plan {
  outdoorDb: number;
  level: { kind: 'sensor' | 'typical' };
  event: { title: string; endsAt: string } | null;
  steps: { horizon: string; text: string; sources: string[] }[];
  sources: { id: string; title: string; source: string }[];
  measures: string[];
  composedBy: 'llm' | 'rules';
}

describe('Plan ochrony przed hałasem', () => {
  let t: Awaited<ReturnType<typeof demoTokens>>;
  let reporter: { token: string; id: number };
  let other: { token: string; id: number };
  before(async () => {
    t = await demoTokens();
    reporter = await registerUser('ochrona');
    other = await registerUser('ochrona-inny');
  });

  it('zgłoszenie hałasu -> plan z krokami opartymi na wpisach bazy wiedzy', async () => {
    const res = await api('POST', '/chat/report', {
      token: reporter.token,
      lang: 'en',
      body: { message: 'Bardzo głośna muzyka z imprezy, nie da się spać', ...QUIET_PLACE },
    });
    assert.equal(res.status, 201);
    const plan = res.body.protection as Plan;
    assert.ok(plan, 'brak planu ochrony');
    assert.ok(plan.outdoorDb > 0);
    assert.ok(['sensor', 'typical'].includes(plan.level.kind));
    assert.ok(plan.steps.length > 0, 'plan bez kroków');
    const ids = plan.sources.map((s) => s.id);
    for (const step of plan.steps) {
      assert.ok(['now', 'tonight', 'recurring'].includes(step.horizon));
      assert.ok(step.sources.length > 0 && step.sources.every((id) => ids.includes(id)), 'krok bez źródła z bazy wiedzy');
    }
    assert.ok(plan.sources.every((s) => s.title && s.source));
  });

  it('zgłoszenie przy trwającym wydarzeniu -> plan zna jego koniec', async () => {
    const created = await api('POST', '/city-events', {
      token: t.admin,
      body: { title: 'Test planu ochrony', startTime: hoursFromNow(-1), endTime: hoursFromNow(2), ...EVENT_PLACE },
    });
    assert.equal(created.status, 201);
    try {
      const res = await api('POST', '/chat/report', {
        token: reporter.token,
        body: { message: 'Głośna muzyka ze sceny', lat: EVENT_PLACE.lat + 0.0005, lng: EVENT_PLACE.lng },
      });
      assert.equal(res.body.status, 'planned');
      const plan = res.body.protection as Plan;
      assert.equal(plan?.event?.title, 'Test planu ochrony');
      assert.ok(new Date(plan.event!.endsAt) > new Date());
    } finally {
      await api('DELETE', `/city-events/${created.body.id}`, { token: t.admin });
    }
  });

  it('treść bez hałasu -> brak planu', async () => {
    const res = await api('POST', '/chat/report', { token: reporter.token, body: { message: 'Dzień dobry, co słychać?', ...QUIET_PLACE } });
    assert.equal(res.body.status, 'needs_info');
    assert.equal(res.body.protection, null);
  });

  it('ocena planu: tylko autor zgłoszenia; ocena trafia do listy bazy wiedzy (analityk)', async () => {
    const res = await api('POST', '/chat/report', {
      token: reporter.token,
      body: { message: 'Hałas z budowy od rana, wiertarki', ...QUIET_PLACE },
    });
    const plan = res.body.protection as Plan;
    const entryIds = plan.sources.map((s) => s.id);

    const body = { reportId: res.body.id, helpful: true, entryIds };
    assert.equal((await api('POST', '/protection/feedback', { token: reporter.token, body })).status, 201);
    // ponowna ocena zastępuje poprzednią
    assert.equal((await api('POST', '/protection/feedback', { token: reporter.token, body })).status, 201);
    assert.equal((await api('POST', '/protection/feedback', { token: other.token, body })).status, 404);
    assert.equal((await api('POST', '/protection/feedback', { token: reporter.token, body: { reportId: res.body.id } })).status, 400);

    assert.equal((await api('GET', '/protection/kb', { token: t.resident })).status, 403);
    const kb = await api('GET', '/protection/kb', { token: t.analyst, lang: 'uk' });
    assert.equal(kb.status, 200);
    assert.ok(kb.body.length >= 20, 'baza wiedzy niezsynchronizowana');
    const rated = kb.body.find((e: { id: string }) => e.id === entryIds[0]);
    assert.ok(rated.helpful >= 1, 'ocena nie została zapisana');
    assert.match(rated.title, /[А-Яа-яІіЇїЄє]/, 'tytuł w języku interfejsu');
  });
});
