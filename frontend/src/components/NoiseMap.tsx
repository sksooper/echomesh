import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertItem, CityEvent, getStopDepartures, QuietRoute, Sensor, TransitSegment, TransitStop } from '../api';
import { t, useI18n } from '../i18n';
import { formatDb } from '../lib/format';
import { dbToRgb, renderHeat } from '../lib/heatmap';
import { noiseBand } from '../lib/noise';
import { isSameRoute } from '../lib/route';
import { stopPopup, stopPopupMessage } from '../lib/stop-popup';
import { formatRange, timeAgo } from '../lib/time';
import { TransitTime, transitLeq, vehiclesAt } from '../lib/transit-noise';

export type LatLngPoint = { lat: number; lng: number };
/** Prośba o przesunięcie mapy; `n` rośnie przy każdym kliknięciu, więc ten sam punkt można pokazać ponownie. */
export type MapFocus = LatLngPoint & { n: number };

export type Layers = { sensors: boolean; heat: boolean; events: boolean; reports: boolean; transit: boolean; stops: boolean };

// Przystanki rysujemy dopiero po przybliżeniu — przy widoku całego miasta byłoby ich za dużo (ok. 2,5 tys.)
const STOPS_MIN_ZOOM = 15;

const WROCLAW: L.LatLngTuple = [51.1079, 17.0385];
// Podpis licencji OpenStreetMap w aktualnym języku (wymagany przez warunki korzystania z kafelków)
const attribution = () => `© ${t('autorzy')} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>`;
const TOOLTIP = { direction: 'top' as const, offset: [0, -10] as L.PointTuple };

function sensorIcon(color: string, stale: boolean, selected: boolean) {
  return L.divIcon({
    className: `sensor-marker${stale ? ' sensor-stale' : ''}${selected ? ' sensor-selected' : ''}`,
    html: `<span class="sensor-pulse" style="--c:${color}"></span><span class="sensor-dot" style="background:${color}"></span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

// Treść podpowiedzi budujemy jako element DOM (textContent) — nazwa czujnika nie jest interpretowana jako HTML
function tooltip(s: Sensor) {
  const el = document.createElement('div');
  const level = s.dbLevel !== null ? formatDb(s.dbLevel) : t('brak danych');
  el.textContent = `${s.name}: ${level} · ${timeAgo(s.lastReadingAt)}`;
  return el;
}

// Styl stref wydarzeń: trwające = fiolet, pełna linia; zaplanowane = szary, przerywana linia
const EVENT_ACTIVE: L.CircleMarkerOptions = { color: '#7c3aed', weight: 2, fillColor: '#7c3aed', fillOpacity: 0.12 };
const EVENT_UPCOMING: L.CircleMarkerOptions = {
  color: '#64748b',
  weight: 2,
  dashArray: '6 6',
  fillColor: '#64748b',
  fillOpacity: 0.06,
};

// Podpowiedź odcinka warstwy "Hałas komunikacji": liczba przejazdów w wybranej godzinie i szacowany poziom
function segmentTooltip(segment: TransitSegment, time: TransitTime) {
  const { trams, buses } = vehiclesAt(segment, time);
  const db = transitLeq(trams, buses);
  const el = document.createElement('div');
  el.textContent = t('Tramwaje: {trams}/h, autobusy: {buses}/h · ok. {db} dB', {
    trams,
    buses,
    db: db === null ? '—' : Math.round(db),
  });
  return el;
}

function eventTooltip(e: CityEvent) {
  const el = document.createElement('div');
  el.textContent = `${e.title} · ${e.active ? t('trwa') : t('zaplanowane')} · ${formatRange(e.startTime, e.endTime)}`;
  return el;
}

type Props = {
  sensors: Sensor[];
  events: CityEvent[];
  /** Alerty ze zatwierdzonych zgłoszeń mieszkańców (marker na mapie, bez treści zgłoszenia). */
  reportAlerts: AlertItem[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  selectedEventId: number | null;
  onSelectEvent: (id: number) => void;
  layers: Layers;
  /** Tryb wskazywania miejsca zgłoszenia: kliknięcie na mapie wywołuje onPick. */
  pickMode: boolean;
  onPick: (lat: number, lng: number) => void;
  reportPoint: LatLngPoint | null;
  focus: MapFocus | null;
  /** Trasa: punkty A / B i policzona linia (null, dopóki nie wyznaczono). */
  routeFrom: LatLngPoint | null;
  routeTo: LatLngPoint | null;
  route: QuietRoute | null;
  /** Komunikacja miejska (null = jeszcze nie pobrano, bo warstwa nie była włączona). */
  transitSegments: TransitSegment[] | null;
  transitTime: TransitTime;
  stops: TransitStop[] | null;
};

export default function NoiseMap({
  sensors,
  events,
  reportAlerts,
  selectedId,
  onSelect,
  selectedEventId,
  onSelectEvent,
  layers,
  pickMode,
  onPick,
  reportPoint,
  focus,
  routeFrom,
  routeTo,
  route,
  transitSegments,
  transitTime,
  stops,
}: Props) {
  // język w zależnościach efektów: po jego zmianie podpowiedzi na mapie budują się od nowa
  const { lang } = useI18n();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const attributionRef = useRef('');
  const groupRef = useRef<L.LayerGroup | null>(null);
  const heatRef = useRef<L.ImageOverlay | null>(null);
  const eventGroupRef = useRef<L.LayerGroup | null>(null);
  const reportGroupRef = useRef<L.LayerGroup | null>(null);
  const reportsKey = useRef('');
  const eventsKey = useRef(''); // odcisk ostatnio narysowanych wydarzeń — bez zmian nie rysujemy ich od nowa
  // id czujnika -> znacznik + "sygnatura" wyglądu (żeby nie podmieniać ikony, gdy nic się nie zmieniło)
  const markers = useRef(new Map<number, { marker: L.Marker; sig: string }>());
  // znaczniki powstają raz, więc handler kliknięcia czyta AKTUALNĄ funkcję z ref-a (inaczej zostałaby stara)
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectEventRef = useRef(onSelectEvent);
  onSelectEventRef.current = onSelectEvent;
  // handlery mapy powstają raz, więc aktualne wartości czytają z ref-ów
  const pickModeRef = useRef(pickMode);
  pickModeRef.current = pickMode;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const reportMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null); // znaczniki A / B i linia trasy
  // komunikacja miejska: tysiące linii i punktów rysujemy na <canvas> (dużo szybciej niż osobne elementy SVG)
  const canvasRef = useRef<L.Canvas | null>(null);
  const stopsCanvasRef = useRef<L.Canvas | null>(null);
  const transitGroupRef = useRef<L.LayerGroup | null>(null);
  const transitLines = useRef<{ segment: TransitSegment; line: L.Polyline }[]>([]);
  const transitTimeRef = useRef(transitTime);
  transitTimeRef.current = transitTime;
  const stopsGroupRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef(layers.stops);
  stopsLayerRef.current = layers.stops;

  // 1) jednorazowa inicjalizacja mapy
  useEffect(() => {
    const map = L.map(el.current!, { center: WROCLAW, zoom: 13 });
    // podpis licencji dodajemy osobno (efekt niżej), żeby zmieniał się razem z językiem
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    groupRef.current = L.layerGroup().addTo(map);
    eventGroupRef.current = L.layerGroup().addTo(map);
    reportGroupRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    canvasRef.current = L.canvas({ padding: 0.5 });
    // przystanki na osobnym płótnie w warstwie znaczników — zawsze nad liniami komunikacji
    stopsCanvasRef.current = L.canvas({ padding: 0.5, pane: 'markerPane' });
    transitGroupRef.current = L.layerGroup();
    stopsGroupRef.current = L.layerGroup();
    mapRef.current = map;
    // przystanki: widoczne tylko po przybliżeniu (i gdy warstwa jest włączona)
    map.on('zoomend', () => {
      const group = stopsGroupRef.current;
      if (!group) return;
      if (stopsLayerRef.current && map.getZoom() >= STOPS_MIN_ZOOM) group.addTo(map);
      else group.remove();
    });
    // kliknięcie w tło mapy (lub w strefę wydarzenia) wskazuje miejsce zgłoszenia — tylko w trybie wyboru
    map.on('click', (e) => {
      if (pickModeRef.current) onPickRef.current(e.latlng.lat, e.latlng.lng);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      groupRef.current = null;
      heatRef.current = null;
      eventGroupRef.current = null;
      reportGroupRef.current = null;
      routeLayerRef.current = null;
      canvasRef.current = null;
      stopsCanvasRef.current = null;
      transitGroupRef.current = null;
      transitLines.current = [];
      stopsGroupRef.current = null;
      reportsKey.current = '';
      attributionRef.current = '';
      reportMarkerRef.current = null;
      eventsKey.current = ''; // po ponownym zamontowaniu (React StrictMode) strefy muszą się narysować na nowo
      markers.current.clear();
    };
  }, []);

  // 1b) podpis licencji OpenStreetMap w aktualnym języku
  useEffect(() => {
    const control = mapRef.current?.attributionControl;
    if (!control) return;
    if (attributionRef.current) control.removeAttribution(attributionRef.current);
    attributionRef.current = attribution();
    control.addAttribution(attributionRef.current);
  }, [lang]);

  // 2) przy każdej zmianie danych aktualizujemy znaczniki, zamiast budować mapę od nowa
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const seen = new Set<number>();
    for (const s of sensors) {
      seen.add(s.id);
      const band = noiseBand(s.dbLevel, s.stale);
      const selected = s.id === selectedId;
      const sig = `${band.hex}|${s.stale}|${selected}`;
      const entry = markers.current.get(s.id);

      if (!entry) {
        const marker = L.marker([s.lat, s.lng], { icon: sensorIcon(band.hex, s.stale, selected) })
          .bindTooltip(tooltip(s), TOOLTIP)
          // w trybie wyboru kliknięcie czujnika wskazuje jego lokalizację zamiast zaznaczać czujnik
          .on('click', () => (pickModeRef.current ? onPickRef.current(s.lat, s.lng) : onSelectRef.current(s.id)))
          .addTo(group);
        markers.current.set(s.id, { marker, sig });
      } else {
        entry.marker.setTooltipContent(tooltip(s));
        if (entry.sig !== sig) {
          entry.marker.setIcon(sensorIcon(band.hex, s.stale, selected));
          entry.sig = sig;
        }
      }
    }
    // usuwamy znaczniki czujników, których już nie ma w danych
    for (const [id, { marker }] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
  }, [sensors, selectedId, lang]);

  // 3) termiczna mapa hałasu: obraz rysowany z modelu IDW i nakładany na mapę (ImageOverlay);
  //    świeżo zatwierdzone zgłoszenia dodają małą, z czasem wygasającą plamę
  //    (obraz odświeża się razem z danymi, więc plama blednie przy każdym odświeżeniu)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const heat = layers.heat ? renderHeat(sensors, events, reportAlerts) : null; // warstwa wyłączona = usuwamy nakładkę
    if (!heat) {
      heatRef.current?.remove();
      heatRef.current = null;
      return;
    }
    if (heatRef.current) {
      heatRef.current.setUrl(heat.url);
      heatRef.current.setBounds(L.latLngBounds(heat.bounds));
    } else {
      heatRef.current = L.imageOverlay(heat.url, heat.bounds, { opacity: 0.6, interactive: false }).addTo(map);
    }
  }, [sensors, events, reportAlerts, layers.heat]);

  // 4) przełącznik warstwy czujników: pokazujemy / chowamy całą grupę znaczników
  useEffect(() => {
    const map = mapRef.current;
    const group = groupRef.current;
    if (!map || !group) return;
    if (layers.sensors) group.addTo(map);
    else group.remove();
  }, [layers.sensors]);

  // 4b) strefy wydarzeń miejskich: koła o promieniu strefy (w metrach — Leaflet skaluje je z mapą)
  useEffect(() => {
    const group = eventGroupRef.current;
    if (!group) return;
    const key = lang + events.map((e) => `${e.id}|${e.title}|${e.active}|${e.lat}|${e.lng}|${e.radiusM}|${e.id === selectedEventId}`).join(';');
    if (key === eventsKey.current) return;
    eventsKey.current = key;

    group.clearLayers();
    for (const e of events) {
      const style = e.active ? EVENT_ACTIVE : EVENT_UPCOMING;
      L.circle([e.lat, e.lng], { radius: e.radiusM, ...style, weight: e.id === selectedEventId ? 4 : 2 })
        .bindTooltip(eventTooltip(e), { sticky: true })
        .on('click', () => {
          if (!pickModeRef.current) onSelectEventRef.current(e.id); // w trybie wyboru klik przechodzi do mapy
        })
        .addTo(group);
    }
  }, [events, selectedEventId, lang]);

  // 4c) przełącznik warstwy wydarzeń
  useEffect(() => {
    const map = mapRef.current;
    const group = eventGroupRef.current;
    if (!map || !group) return;
    if (layers.events) group.addTo(map);
    else group.remove();
  }, [layers.events]);

  // 5) wybór czujnika (z mapy lub z listy) przesuwa mapę na ten czujnik
  useEffect(() => {
    const map = mapRef.current;
    const s = sensors.find((x) => x.id === selectedId);
    if (map && s) map.flyTo([s.lat, s.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
    // celowo tylko selectedId — nie chcemy przesuwać mapy przy każdym odświeżeniu danych
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // 6) wybór wydarzenia (z mapy lub z listy) przesuwa mapę na to wydarzenie
  useEffect(() => {
    const map = mapRef.current;
    const e = events.find((x) => x.id === selectedEventId);
    if (map && e) map.flyTo([e.lat, e.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId]);

  // 7) kursor "celownik" w trybie wyboru miejsca
  useEffect(() => {
    mapRef.current?.getContainer().classList.toggle('picking', pickMode);
  }, [pickMode]);

  // 8) znacznik miejsca zgłoszenia — można go przeciągnąć, żeby poprawić położenie
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!reportPoint) {
      reportMarkerRef.current?.remove();
      reportMarkerRef.current = null;
      return;
    }
    if (reportMarkerRef.current) {
      reportMarkerRef.current.setLatLng([reportPoint.lat, reportPoint.lng]);
    } else {
      const marker = L.marker([reportPoint.lat, reportPoint.lng], {
        draggable: true,
        icon: L.divIcon({
          className: 'report-pin',
          html: '<span></span>',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      }).addTo(map);
      marker.on('dragend', () => {
        const p = marker.getLatLng();
        onPickRef.current(p.lat, p.lng);
      });
      reportMarkerRef.current = marker;
    }
  }, [reportPoint]);

  // 7b) markery zatwierdzonych zgłoszeń mieszkańców (kwadraty); rysujemy je od nowa tylko, gdy dane się zmienią
  useEffect(() => {
    const group = reportGroupRef.current;
    if (!group) return;
    const key = lang + reportAlerts.map((a) => `${a.id}|${a.lat}|${a.lng}|${a.description}`).join(';');
    if (key === reportsKey.current) return;
    reportsKey.current = key;

    group.clearLayers();
    for (const a of reportAlerts) {
      if (a.lat === null || a.lng === null) continue;
      const tip = document.createElement('div');
      tip.textContent = `${a.description} · ${timeAgo(a.createdAt)}`;
      L.marker([a.lat, a.lng], {
        icon: L.divIcon({ className: 'report-alert', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
      })
        .bindTooltip(tip, TOOLTIP)
        .addTo(group);
    }
  }, [reportAlerts, lang]);

  // 7c) przełącznik warstwy zgłoszeń
  useEffect(() => {
    const map = mapRef.current;
    const group = reportGroupRef.current;
    if (!map || !group) return;
    if (layers.reports) group.addTo(map);
    else group.remove();
  }, [layers.reports]);

  // 11) warstwa "Hałas komunikacji": linie odcinków między przystankami (tworzone raz, po pobraniu danych)
  useEffect(() => {
    const group = transitGroupRef.current;
    if (!group || !transitSegments) return;
    group.clearLayers();
    transitLines.current = transitSegments.map((segment) => ({
      segment,
      line: L.polyline(segment.coords, { renderer: canvasRef.current!, lineCap: 'round', interactive: true })
        // treść podpowiedzi liczona przy najechaniu — zawsze dla aktualnie wybranej godziny
        .bindTooltip(() => segmentTooltip(segment, transitTimeRef.current), { sticky: true }),
    }));
  }, [transitSegments]);

  // 11b) kolor i grubość odcinków dla wybranego typu dnia i godziny; odcinki bez przejazdów chowamy
  useEffect(() => {
    const group = transitGroupRef.current;
    if (!group) return;
    for (const { segment, line } of transitLines.current) {
      const { trams, buses } = vehiclesAt(segment, transitTime);
      const db = transitLeq(trams, buses);
      if (db === null) {
        group.removeLayer(line);
        continue;
      }
      line.setStyle({ color: `rgb(${dbToRgb(db).join(',')})`, weight: trams > 0 ? 5 : 3, opacity: 0.85 });
      group.addLayer(line);
    }
  }, [transitSegments, transitTime, lang]);

  // 11c) przełącznik warstwy "Hałas komunikacji"
  useEffect(() => {
    const map = mapRef.current;
    const group = transitGroupRef.current;
    if (!map || !group) return;
    if (layers.transit) group.addTo(map);
    else group.remove();
  }, [layers.transit]);

  // 12) przystanki: kółka na mapie; kliknięcie pokazuje najbliższe odjazdy i hałas przy przystanku
  useEffect(() => {
    const group = stopsGroupRef.current;
    if (!group || !stops) return;
    group.clearLayers();
    for (const stop of stops) {
      const marker = L.circleMarker([stop.lat, stop.lng], {
        renderer: stopsCanvasRef.current!,
        radius: 5,
        color: '#334155',
        weight: 2,
        fillColor: '#ffffff',
        fillOpacity: 1,
      })
        .bindTooltip(stop.name, TOOLTIP)
        .bindPopup('', { maxWidth: 320 }) // treść ustawia handler kliknięcia poniżej
        .addTo(group);
      marker.on('click', () => {
        if (pickModeRef.current) {
          marker.closePopup();
          onPickRef.current(stop.lat, stop.lng); // w trybie wyboru przystanek wskazuje miejsce (jak czujnik)
          return;
        }
        marker.setPopupContent(stopPopupMessage(stop.name, t('Ładowanie odjazdów…')));
        getStopDepartures(stop.id)
          .then((data) => marker.setPopupContent(stopPopup(data)))
          .catch(() => marker.setPopupContent(stopPopupMessage(stop.name, t('Nie udało się pobrać odjazdów.'))));
      });
    }
  }, [stops]);

  // 12b) przełącznik warstwy przystanków (z uwzględnieniem przybliżenia)
  useEffect(() => {
    const map = mapRef.current;
    const group = stopsGroupRef.current;
    if (!map || !group) return;
    if (layers.stops && map.getZoom() >= STOPS_MIN_ZOOM) group.addTo(map);
    else group.remove();
  }, [layers.stops]);

  // 10) trasa: znaczniki A / B, cicha trasa (niebieska) i najkrótsza (szara, przerywana); widok dopasowuje się do obu
  useEffect(() => {
    const layer = routeLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    const pin = (point: LatLngPoint, letter: string, cls: string) =>
      L.marker([point.lat, point.lng], {
        interactive: false,
        icon: L.divIcon({ className: `route-pin ${cls}`, html: `<span>${letter}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
      }).addTo(layer);

    if (route) {
      // najkrótsza trasa: szara, przerywana (pod spodem); cicha: niebieska, pełna linia (na wierzchu)
      const quiet = L.polyline(route.quiet.coordinates, { color: '#2563eb', weight: 5, opacity: 0.9 });
      const bounds = quiet.getBounds();
      if (!isSameRoute(route)) {
        const direct = L.polyline(route.direct.coordinates, { color: '#64748b', weight: 4, opacity: 0.9, dashArray: '8 8' }).addTo(layer);
        bounds.extend(direct.getBounds());
      }
      quiet.addTo(layer);
      map.fitBounds(bounds, { padding: [48, 48] });
    }
    if (routeFrom) pin(routeFrom, 'A', 'route-pin-a');
    if (routeTo) pin(routeTo, 'B', 'route-pin-b');
  }, [routeFrom, routeTo, route]);

  // 9) przesunięcie mapy na wskazany punkt (np. po kliknięciu zgłoszenia na liście)
  useEffect(() => {
    if (focus) mapRef.current?.flyTo([focus.lat, focus.lng], Math.max(mapRef.current.getZoom(), 16), { duration: 0.6 });
  }, [focus]);

  // isolate: z-index warstw Leaflet nie wychodzi poza mapę, więc legenda (z-10) zawsze jest nad nią
  return <div ref={el} className="isolate h-full w-full" />;
}
