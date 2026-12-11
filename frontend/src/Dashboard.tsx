import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { tk, useI18n } from './i18n';
import { roleLabel } from './lib/roles';
import {
  AlertItem,
  CityEvent,
  getAlerts,
  getEvents,
  getHealth,
  getMyReports,
  getPendingReports,
  getSensors,
  getTransitSegments,
  getTransitStops,
  Health,
  ModerationItem,
  MyReport,
  QuietRoute,
  Sensor,
  TransitFeed,
  TransitSegment,
  TransitStop,
} from './api';
import { currentTransitTime, TransitTime } from './lib/transit-noise';
import AdminView from './components/AdminView';
import AnalyticsView from './components/AnalyticsView';
import ChangePasswordDialog from './components/ChangePasswordDialog';
import ChatPanel from './components/ChatPanel';
import EventFeed from './components/EventFeed';
import EventList from './components/EventList';
import HeaderMenu from './components/HeaderMenu';
import LanguageSwitcher from './components/LanguageSwitcher';
import ThemeToggle from './components/ThemeToggle';
import MapOverlay from './components/MapOverlay';
import ModerationQueue from './components/ModerationQueue';
import MyReportsList from './components/MyReportsList';
import NoiseMap, { LatLngPoint, Layers, MapFocus } from './components/NoiseMap';
import Icon from './components/Icon';
import PanelTabs, { PanelTab } from './components/PanelTabs';
import RoutePlanner from './components/RoutePlanner';
import SensorList from './components/SensorList';

/** Widok całej aplikacji: mapa z panelem, analityka (analityk+), administracja (admin). */
type View = 'map' | 'analytics' | 'admin';
type Tab = 'feed' | 'sensors' | 'events' | 'route' | 'reports' | 'moderation';
/** Co oznacza najbliższe kliknięcie na mapie. */
type PickTarget = 'report' | 'from' | 'to' | null;
// etykiety to klucze tłumaczeń (tk) — tłumaczone przy rysowaniu, więc zmieniają się razem z językiem
const TABS: PanelTab<Tab>[] = [
  { id: 'feed', label: tk('Strumień'), icon: 'feed' },
  { id: 'sensors', label: tk('Czujniki'), icon: 'sensors' },
  { id: 'events', label: tk('Wydarzenia'), icon: 'events' },
  { id: 'route', label: tk('Trasa'), icon: 'route' },
  { id: 'reports', label: tk('Zgłoszenia'), icon: 'reports' },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { t, lang } = useI18n();
  const [health, setHealth] = useState<Health | null>(null);
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [events, setEvents] = useState<CityEvent[]>([]);
  // zatwierdzone zgłoszenia z ostatnich 6 godzin — znaczniki na mapie widoczne dla wszystkich
  const [reportAlerts, setReportAlerts] = useState<AlertItem[]>([]);
  const [myReports, setMyReports] = useState<MyReport[]>([]);
  const [pending, setPending] = useState<ModerationItem[]>([]);
  const [refresh, setRefresh] = useState(0); // zwiększenie wymusza natychmiastowe odświeżenie danych
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [offline, setOffline] = useState(false);
  const [tab, setTab] = useState<Tab>('feed');
  // telefon: panel z zakładkami wysuwa się od dołu nad mapą (na komputerze panel boczny jest widoczny zawsze)
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState<View>('map');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  // miejsce zgłoszenia hałasu wskazywane na mapie (używa go okno czatu)
  const [chatOpen, setChatOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // jedno miejsce decyduje, do czego służy kliknięcie na mapie: zgłoszenie hałasu albo początek / koniec trasy
  const [pickTarget, setPickTarget] = useState<PickTarget>(null);
  const [routeFrom, setRouteFrom] = useState<LatLngPoint | null>(null);
  const [routeTo, setRouteTo] = useState<LatLngPoint | null>(null);
  const [route, setRoute] = useState<QuietRoute | null>(null);
  const [reportPoint, setReportPoint] = useState<LatLngPoint | null>(null);
  const [layers, setLayers] = useState<Layers>({ sensors: true, heat: true, events: true, reports: true, transit: false, stops: false });
  // komunikacja miejska: dane pobieramy dopiero przy pierwszym włączeniu warstwy (to kilka tysięcy odcinków)
  const [transitSegments, setTransitSegments] = useState<TransitSegment[] | null>(null);
  const [transitFeed, setTransitFeed] = useState<TransitFeed | null>(null);
  const [transitTime, setTransitTime] = useState<TransitTime>(() => currentTransitTime());
  const [stops, setStops] = useState<TransitStop[] | null>(null);
  // filtry strumienia zdarzeń; minDb = 0 oznacza "bez progu"
  const [filters, setFilters] = useState({ hours: 24, minDb: 0 });

  // moderacja: analityk i administrator (zgodnie z @Roles('analyst') na backendzie)
  const canModerate = user !== null && user.role !== 'resident';

  useEffect(() => {
    // kilka zapytań równolegle; jeśli któreś się nie uda, pokazujemy "brak połączenia"
    const load = () =>
      Promise.all([
        getHealth(),
        getSensors(),
        getAlerts({ hours: filters.hours, minDb: filters.minDb || undefined }),
        getEvents(),
        getMyReports(),
        getAlerts({ source: 'report', hours: 6, limit: 100 }),
        canModerate ? getPendingReports() : Promise.resolve<ModerationItem[]>([]),
      ])
        .then(([h, s, a, ev, mine, reports, queue]) => {
          setHealth(h);
          setSensors(s);
          setAlerts(a);
          setEvents(ev);
          setMyReports(mine);
          setReportAlerts(reports);
          setPending(queue);
          setOffline(false);
        })
        .catch(() => setOffline(true));
    load();
    const id = setInterval(load, 5_000); // odświeżanie co 5 s — widać efekt działania symulatora
    // funkcja sprzątająca: zatrzymuje timer przy odmontowaniu komponentu
    return () => clearInterval(id);
    // zmiana filtrów, „refresh” lub języka uruchamia efekt ponownie (natychmiastowe odświeżenie — np. opisy alertów
    // przychodzą z backendu w nowym języku od razu, a nie dopiero przy następnym odpytaniu po 5 s)
  }, [filters, refresh, canModerate, lang]);

  useEffect(() => {
    if (layers.transit && transitSegments === null) {
      getTransitSegments()
        .then((data) => {
          setTransitSegments(data.segments);
          setTransitFeed(data.feed);
        })
        .catch(() => setTransitSegments([]));
    }
  }, [layers.transit, transitSegments]);

  useEffect(() => {
    if (layers.stops && stops === null) getTransitStops().then(setStops).catch(() => setStops([]));
  }, [layers.stops, stops]);

  // wybór czujnika (kliknięcie na mapie lub na liście) pokazuje zakładkę z czujnikami
  const selectSensor = (id: number) => {
    setSelectedId(id);
    openTab('sensors');
  };

  // wybór wydarzenia (strefa na mapie lub karta na liście) pokazuje zakładkę z wydarzeniami
  const selectEvent = (id: number) => {
    setSelectedEventId(id);
    openTab('events');
  };

  // pokazanie zakładki (i wysunięcie panelu na telefonie)
  const openTab = (id: Tab) => {
    setTab(id);
    setSheetOpen(true);
  };

  // dolna nawigacja na telefonie: ponowne dotknięcie aktywnej zakładki chowa panel
  const toggleTab = (id: Tab) => {
    if (id === tab && sheetOpen) setSheetOpen(false);
    else openTab(id);
  };

  // Kliknięcie na mapie (lub przeciągnięcie znacznika zgłoszenia): wynik trafia tam, gdzie wskazał pickTarget
  const handlePick = (lat: number, lng: number) => {
    const point = { lat, lng };
    if (pickTarget === 'from') {
      setRouteFrom(point);
      setRoute(null); // zmiana punktu unieważnia policzoną trasę
    } else if (pickTarget === 'to') {
      setRouteTo(point);
      setRoute(null);
    } else {
      setReportPoint(point);
    }
    setPickTarget(null);
  };

  const clearRoute = () => {
    setRouteFrom(null);
    setRouteTo(null);
    setRoute(null);
  };

  // pokazanie miejsca zgłoszenia na mapie (na telefonie chowamy panel, żeby punkt nie był pod nim)
  const focusOn = (lat: number, lng: number) => {
    setFocus((f) => ({ lat, lng, n: (f?.n ?? 0) + 1 }));
    setSheetOpen(false);
  };

  // zakładki widoków zależą od roli: analityka widzi analityk i administrator
  const navItems: { id: View; label: string }[] = [
    { id: 'map', label: t('Mapa') },
    ...(canModerate ? [{ id: 'analytics' as View, label: t('Analityka') }] : []),
    ...(user?.role === 'admin' ? [{ id: 'admin' as View, label: t('Administracja') }] : []),
  ];

  const tabs: PanelTab<Tab>[] = [
    ...TABS.map((item) => ({ ...item, label: t(item.label) })),
    ...(canModerate ? [{ id: 'moderation' as Tab, label: t('Moderacja'), icon: 'moderation' as const, badge: pending.length }] : []),
  ];
  const activeLabel = tabs.find((item) => item.id === tab)?.label ?? '';
  // przy wskazywaniu punktu na mapie panel na telefonie znika, żeby nie zasłaniał mapy
  const showSheet = sheetOpen && pickTarget === null;

  // Stan systemu w nagłówku — bez technicznych szczegółów (wersje PostGIS itp. zostają w /health)
  const ok = !offline && health?.db.up === true;
  const statusText = offline
    ? t('Brak połączenia z serwerem')
    : health && !health.db.up
      ? t('Problem z bazą danych')
      : health
        ? t('System działa')
        : t('Łączenie…');

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between gap-4 border-b bg-white px-4 py-2 md:px-6 md:py-3">
        <span className="whitespace-nowrap text-xl font-semibold">EchoMesh</span>
        {/* telefon (< md): stan systemu jako kropka + menu ☰ z resztą elementów nagłówka */}
        <div className="flex items-center gap-3 md:hidden">
          <span title={statusText} className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-green-500' : 'bg-red-500'}`} />
          <HeaderMenu
            navItems={navItems}
            view={view}
            onView={setView}
            userLabel={user ? `${user.name} · ${roleLabel(user.role)}` : null}
            statusText={statusText}
            ok={ok}
            onLogout={logout}
            onChangePassword={() => setPasswordOpen(true)}
          />
        </div>
        {/* szerszy ekran (md+): wszystko w nagłówku; podpisy mniej ważne chowamy na węższych ekranach */}
        <nav className="hidden flex-1 gap-1 md:flex">
          {navItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setView(n.id)}
              className={`whitespace-nowrap rounded px-3 py-1 text-sm font-medium ${
                view === n.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {n.label}
            </button>
          ))}
        </nav>
        <div className="hidden items-center gap-4 whitespace-nowrap text-sm text-slate-600 md:flex">
          <span className="flex items-center gap-2" title={statusText}>
            <span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="hidden lg:inline">{statusText}</span>
          </span>
          {user && (
            <span className="hidden xl:inline">
              <span className="font-medium text-slate-900">{user.name}</span> · {roleLabel(user.role)}
            </span>
          )}
          <LanguageSwitcher />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setPasswordOpen(true)}
            title={t('Zmień hasło')}
            aria-label={t('Zmień hasło')}
            className="rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Icon name="key" size={16} />
          </button>
          <button
            type="button"
            onClick={logout}
            className="whitespace-nowrap rounded border border-slate-300 px-3 py-1 hover:bg-slate-50"
          >
            {t('Wyloguj')}
          </button>
        </div>
      </header>
      {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}

      {view === 'analytics' && canModerate ? (
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <AnalyticsView sensors={sensors} />
        </main>
      ) : view === 'admin' && user?.role === 'admin' ? (
        <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <AdminView sensors={sensors} onChanged={() => setRefresh((n) => n + 1)} />
        </main>
      ) : (
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="relative flex min-h-0 flex-1">
          {/* mapa zajmuje całą dostępną przestrzeń */}
          <div className="relative min-h-0 flex-1">
            <NoiseMap
              sensors={sensors}
              events={events}
              reportAlerts={reportAlerts}
              selectedId={selectedId}
              onSelect={selectSensor}
              selectedEventId={selectedEventId}
              onSelectEvent={selectEvent}
              layers={layers}
              pickMode={pickTarget !== null}
              onPick={handlePick}
              reportPoint={reportPoint}
              focus={focus}
              routeFrom={routeFrom}
              routeTo={routeTo}
              route={route}
              transitSegments={transitSegments}
              transitTime={transitTime}
              stops={stops}
            />
            <MapOverlay
              layers={layers}
              onChange={setLayers}
              transitTime={transitTime}
              onTransitTimeChange={setTransitTime}
              transitFeed={transitFeed}
              transitEmpty={transitSegments !== null && transitSegments.length === 0}
            />
            {(pickTarget === 'from' || pickTarget === 'to') && (
              <div className="absolute left-1/2 top-16 z-20 flex w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white shadow sm:top-3">
                {pickTarget === 'from' ? t('Kliknij na mapie punkt startu (A)') : t('Kliknij na mapie punkt docelowy (B)')}
                <button type="button" onClick={() => setPickTarget(null)} className="whitespace-nowrap rounded border border-white/40 px-2 py-0.5 hover:bg-white/10">
                  {t('Anuluj')}
                </button>
              </div>
            )}
            <ChatPanel
              open={chatOpen}
              onOpenChange={setChatOpen}
              pickMode={pickTarget === 'report'}
              onPickModeChange={(pick) => setPickTarget(pick ? 'report' : null)}
              reportPoint={reportPoint}
              onClearPoint={() => setReportPoint(null)}
            />
          </div>

          {/*
            Panel z zakładkami. Komputer (lg+): stały panel boczny z zakładkami u góry.
            Telefon: ten sam panel jako "szuflada" wysuwana od dołu nad mapą (zakładki są w dolnym pasku nawigacji).
          */}
          <aside
            className={`absolute inset-x-0 bottom-0 z-30 max-h-[60%] min-h-0 flex-col rounded-t-2xl border-t bg-white shadow-2xl lg:static lg:z-auto lg:flex lg:max-h-none lg:w-96 xl:w-[26rem] lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none ${
              showSheet ? 'flex' : 'hidden'
            }`}
          >
            <div className="flex items-center justify-between border-b px-4 py-2 lg:hidden">
              <span className="font-medium">{activeLabel}</span>
              <button type="button" onClick={() => setSheetOpen(false)} aria-label={t('Zamknij panel')} className="rounded p-1 text-slate-500 hover:bg-slate-100">
                <Icon name="close" />
              </button>
            </div>
            <PanelTabs tabs={tabs} active={tab} onSelect={setTab} placement="top" className="hidden lg:grid" />
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {tab === 'feed' && (
                <EventFeed alerts={alerts} hours={filters.hours} minDb={filters.minDb} onChange={setFilters} />
              )}
              {tab === 'sensors' && <SensorList sensors={sensors} selectedId={selectedId} onSelect={selectSensor} />}
              {tab === 'events' && <EventList events={events} selectedId={selectedEventId} onSelect={selectEvent} />}
              {tab === 'route' && (
                <RoutePlanner
                  from={routeFrom}
                  to={routeTo}
                  route={route}
                  onPick={setPickTarget}
                  onRoute={setRoute}
                  onClear={clearRoute}
                />
              )}
              {tab === 'reports' && <MyReportsList reports={myReports} onFocus={focusOn} />}
              {tab === 'moderation' && canModerate && (
                <ModerationQueue items={pending} onChanged={() => setRefresh((n) => n + 1)} onFocus={focusOn} />
              )}
            </div>
          </aside>
        </div>
        {/* dolna nawigacja na telefonie */}
        <PanelTabs tabs={tabs} active={showSheet ? tab : null} onSelect={toggleTab} placement="bottom" className="lg:hidden" />
      </main>
      )}
    </div>
  );
}
