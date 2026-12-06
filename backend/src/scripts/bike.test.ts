import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyWay } from './bike';

describe('dostęp dla pieszych i rowerów (tagi OSM)', () => {
  it('droga rowerowa: rower w obie strony, najwygodniej; piesi tylko z pozwoleniem', () => {
    assert.deepEqual(classifyWay({ highway: 'cycleway' }), { foot: false, bikeForward: true, bikeBackward: true, bikeFactor: 1 });
    assert.equal(classifyWay({ highway: 'cycleway', foot: 'designated' }).foot, true);
  });

  it('chodnik: pieszo tak, rowerem tylko z bicycle=yes/designated; schody nigdy rowerem', () => {
    const footway = classifyWay({ highway: 'footway' });
    assert.equal(footway.foot, true);
    assert.equal(footway.bikeForward || footway.bikeBackward, false);
    assert.equal(classifyWay({ highway: 'footway', bicycle: 'yes' }).bikeForward, true);
    assert.equal(classifyWay({ highway: 'footway', bicycle: 'designated' }).bikeFactor, 1);
    assert.equal(classifyWay({ highway: 'steps', bicycle: 'yes' }).bikeForward, false);
  });

  it('zakazy: bicycle=no / dismount, foot=no', () => {
    assert.equal(classifyWay({ highway: 'residential', bicycle: 'no' }).bikeForward, false);
    assert.equal(classifyWay({ highway: 'pedestrian', bicycle: 'dismount' }).bikeForward, false);
    assert.equal(classifyWay({ highway: 'primary', foot: 'no' }).foot, false);
  });

  it('ruchliwa ulica jest mniej wygodna, chyba że ma pas lub drogę rowerową', () => {
    const primary = classifyWay({ highway: 'primary' }).bikeFactor;
    const residential = classifyWay({ highway: 'residential' }).bikeFactor;
    assert.ok(primary > residential);
    assert.equal(classifyWay({ highway: 'primary', 'cycleway:right': 'track' }).bikeFactor, 1.05);
  });

  it('ulica jednokierunkowa: rower tylko zgodnie z kierunkiem; oneway=-1 odwrotnie', () => {
    assert.deepEqual(
      (({ bikeForward, bikeBackward }) => [bikeForward, bikeBackward])(classifyWay({ highway: 'residential', oneway: 'yes' })),
      [true, false],
    );
    const reversed = classifyWay({ highway: 'residential', oneway: '-1' });
    assert.deepEqual([reversed.bikeForward, reversed.bikeBackward], [false, true]);
    // rondo jest jednokierunkowe nawet bez tagu oneway
    assert.equal(classifyWay({ highway: 'tertiary', junction: 'roundabout' }).bikeBackward, false);
  });

  it('kontrapas: oneway:bicycle=no albo cycleway=opposite_lane pozwala jechać pod prąd', () => {
    assert.equal(classifyWay({ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' }).bikeBackward, true);
    assert.equal(classifyWay({ highway: 'residential', oneway: 'yes', cycleway: 'opposite_lane' }).bikeBackward, true);
  });

  it('pieszy może iść pod prąd ulicy jednokierunkowej (kierunek dotyczy tylko rowerów)', () => {
    assert.equal(classifyWay({ highway: 'residential', oneway: 'yes' }).foot, true);
  });
});
