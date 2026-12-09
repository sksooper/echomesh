import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildFeed, forEachRow, locateStops, parseGtfsTime, simplify, splitCsvLine } from './gtfs';

describe('GTFS — CSV i czas', () => {
  it('dzieli linię CSV z cudzysłowami i przecinkami w polu', () => {
    assert.deepEqual(splitCsvLine('A,"Plac Grunwaldzki, rondo","Rzeczna ""Most""",'), ['A', 'Plac Grunwaldzki, rondo', 'Rzeczna "Most"', '']);
  });

  it('czyta wiersze po nazwach kolumn, z BOM i końcami linii Windows', () => {
    const rows: string[] = [];
    forEachRow('﻿stop_id,stop_name\r\n1,Rynek\r\n\r\n2,"Dworzec, peron"\r\n', (get) => rows.push(`${get('stop_id')}:${get('stop_name')}:${get('brak')}`));
    assert.deepEqual(rows, ['1:Rynek:', '2:Dworzec, peron:']);
  });

  it('zamienia czas GTFS na minuty, także po północy', () => {
    assert.equal(parseGtfsTime('06:12:00'), 372);
    assert.equal(parseGtfsTime('25:10:00'), 1510);
    assert.equal(parseGtfsTime('x'), null);
  });
});

describe('GTFS — geometria', () => {
  it('przypisuje przystanki do punktów trasy tylko do przodu (trasa tam i z powrotem tą samą ulicą)', () => {
    // tam: lng 17.00 -> 17.04, powrót tą samą ulicą
    const shape: [number, number][] = [0, 1, 2, 3, 4, 3, 2, 1, 0].map((i) => [51.1, 17 + i * 0.01]);
    const idx = locateStops(shape, [
      [51.1, 17.0],
      [51.1, 17.04],
      [51.1, 17.02], // na powrocie — musi trafić w punkt 6, nie 2
    ]);
    assert.deepEqual(idx, [0, 4, 6]);
  });

  it('upraszcza prostą linię do końców, zachowuje zakręt', () => {
    const straight: [number, number][] = [0, 1, 2, 3].map((i) => [51.1, 17 + i * 0.001]);
    assert.equal(simplify(straight, 4).length, 2);
    const corner: [number, number][] = [[51.1, 17.0], [51.1, 17.01], [51.11, 17.01]];
    assert.equal(simplify(corner, 4).length, 3);
  });
});

describe('GTFS — buildFeed', () => {
  const files = new Map([
    ['stops.txt', 'stop_id,stop_code,stop_name,stop_lat,stop_lon\n1,11,"A",51.1,17.0\n2,22,"B",51.1,17.01\n3,33,"C",51.1,17.02'],
    ['routes.txt', 'route_id,route_short_name,route_type\n33,33,0\nK,K,3'],
    // usługa "w" = pon–pt, "s" = sobota
    ['calendar.txt', 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nw,1,1,1,1,1,0,0,20261026,20261115\ns,0,0,0,0,0,1,0,20261026,20261115'],
    ['feed_info.txt', 'feed_publisher_name,feed_start_date,feed_end_date\nUM,20261026,20261116'],
    ['trips.txt', 'route_id,service_id,trip_id,trip_headsign\n33,w,t1,"C"\n33,s,t2,"C"\nK,w,b1,"A"'],
    [
      'stop_times.txt',
      [
        'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type',
        // kolejność wierszy celowo pomieszana — liczy się stop_sequence
        't1,08:02:00,08:02:00,2,2,0',
        't1,08:00:00,08:00:00,1,1,0',
        't1,08:04:00,08:04:00,3,3,1',
        't2,08:00:00,08:00:00,1,1,0',
        't2,08:02:00,08:02:00,2,2,0',
        'b1,24:30:00,24:30:00,3,1,0',
        'b1,24:33:00,24:33:00,1,2,0',
      ].join('\n'),
    ],
  ]);
  const feed = buildFeed(files);

  it('wczytuje przystanki i okres ważności', () => {
    assert.equal(feed.stops.length, 3);
    assert.equal(feed.validFrom, '2026-10-26');
    assert.equal(feed.validTo, '2026-11-16'); // feed_info ma pierwszeństwo przed calendar
  });

  it('łączy ten sam odjazd z różnych dni w jedną maskę; ostatni przystanek kursu nie jest odjazdem', () => {
    const fromA = feed.departures.filter((d) => d.stopId === '1' && d.route === '33');
    assert.deepEqual(fromA, [{ stopId: '1', route: '33', mode: 'tram', headsign: 'C', depMin: 480, days: 0b0111111 }]);
    assert.equal(feed.departures.some((d) => d.stopId === '3' && d.route === '33'), false);
    assert.equal(feed.departures.some((d) => d.stopId === '1' && d.route === 'K'), false);
  });

  it('liczy przejazdy na odcinkach wg typu dnia i godziny (kurs po północy -> godzina 0)', () => {
    const ab = feed.segments.find((s) => s.fromStop === '1' && s.toStop === '2')!;
    assert.equal(ab.tram[8], 1); // dzień roboczy, 8:00
    assert.equal(ab.tram[24 + 8], 1); // sobota, 8:00
    assert.equal(ab.tram[48 + 8], 0); // niedziela
    const ca = feed.segments.find((s) => s.fromStop === '3' && s.toStop === '1')!;
    assert.equal(ca.bus[0], 1);
    assert.deepEqual(ca.coords[0], [51.1, 17.02]); // bez shapes.txt odcinek to prosta między przystankami
  });

  it('wymaga podstawowych plików GTFS', () => {
    assert.throws(() => buildFeed(new Map([['stops.txt', 'stop_id']])), /routes\.txt/);
  });
});
