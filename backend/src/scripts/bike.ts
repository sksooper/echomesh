/*
 * Kto może jechać / iść danym odcinkiem drogi — na podstawie tagów OpenStreetMap (czysta funkcja, testy w bike.test.ts).
 *
 *  foot          — czy pieszy może tędy iść,
 *  bikeForward   — czy rower może jechać zgodnie z kierunkiem rysowania drogi w OSM (kolejność węzłów),
 *  bikeBackward  — czy rower może jechać pod prąd tego kierunku (ulice jednokierunkowe!),
 *  bikeFactor    — "jak wygodnie" dla roweru: mnożnik długości w koszcie trasy (1,0 = droga rowerowa,
 *                  więcej = mniej przyjazne: ruchliwa ulica, chodnik współdzielony z pieszymi). Algorytm woli więc
 *                  trochę dłuższą trasę po drogach rowerowych niż krótszą po ruchliwej ulicy.
 */

export interface WayAccess {
  foot: boolean;
  bikeForward: boolean;
  bikeBackward: boolean;
  bikeFactor: number;
}

/** Typy dróg dostępne dla pieszych (autostrady i drogi ekspresowe pomijamy) — wspólne z zapytaniem Overpass. */
export const WALKABLE_HIGHWAYS = [
  'footway', 'path', 'pedestrian', 'steps', 'living_street', 'residential', 'service', 'unclassified',
  'tertiary', 'tertiary_link', 'secondary', 'secondary_link', 'primary', 'primary_link', 'track', 'road',
];

// Mnożnik wygody dla roweru według typu drogi (gdy nie ma na niej infrastruktury rowerowej)
const BIKE_FACTOR: Record<string, number> = {
  cycleway: 1.0,
  living_street: 1.15,
  residential: 1.2,
  service: 1.2,
  unclassified: 1.2,
  road: 1.2,
  track: 1.3,
  path: 1.3,
  tertiary: 1.35,
  tertiary_link: 1.35,
  footway: 1.4, // tylko z pozwoleniem dla rowerów — dzielimy przestrzeń z pieszymi
  pedestrian: 1.4,
  secondary: 1.5,
  secondary_link: 1.5,
  primary: 1.8,
  primary_link: 1.8,
};

const YES = /^(yes|designated|permissive)$/;
const NO = /^(no|private|dismount)$/;
// Pas lub droga rowerowa wzdłuż ulicy (cycleway=lane, cycleway:right=track…)
const CYCLE_INFRA = /^(lane|track|shared_lane|share_busway)$/;
// Jazda rowerem pod prąd ulicy jednokierunkowej (kontrapas)
const CONTRAFLOW = /^(opposite|opposite_lane|opposite_track)$/;

export function classifyWay(tags: Record<string, string> = {}): WayAccess {
  const highway = tags.highway ?? '';

  // --- piesi ---
  const footTag = tags.foot ?? '';
  const foot =
    highway === 'cycleway'
      ? YES.test(footTag) // droga rowerowa: piesi tylko z wyraźnym pozwoleniem
      : WALKABLE_HIGHWAYS.includes(highway) && !/^(no|private)$/.test(footTag);

  // --- rowery: czy w ogóle wolno ---
  const bicycle = tags.bicycle ?? '';
  let bike: boolean;
  if (highway === 'cycleway') bike = true;
  else if (NO.test(bicycle) || highway === 'steps') bike = false;
  else if (highway === 'footway' || highway === 'pedestrian') bike = YES.test(bicycle); // chodnik: tylko z pozwoleniem
  else bike = highway in BIKE_FACTOR;

  if (!bike) return { foot, bikeForward: false, bikeBackward: false, bikeFactor: 1 };

  // --- wygoda ---
  const sides = [tags.cycleway, tags['cycleway:both'], tags['cycleway:left'], tags['cycleway:right']];
  const hasInfra = sides.some((v) => v !== undefined && CYCLE_INFRA.test(v));
  const bikeFactor = highway === 'cycleway' || bicycle === 'designated' ? 1.0 : hasInfra ? 1.05 : BIKE_FACTOR[highway];

  // --- kierunek (ulice jednokierunkowe) ---
  const oneway = tags['oneway:bicycle'] ?? tags.oneway ?? (tags.junction === 'roundabout' ? 'yes' : 'no');
  const contraflow = tags['oneway:bicycle'] === 'no' || sides.some((v) => v !== undefined && CONTRAFLOW.test(v));
  if (contraflow || !/^(yes|true|1|-1)$/.test(oneway)) return { foot, bikeForward: true, bikeBackward: true, bikeFactor };
  return oneway === '-1'
    ? { foot, bikeForward: false, bikeBackward: true, bikeFactor } // jednokierunkowa "pod prąd" rysowania
    : { foot, bikeForward: true, bikeBackward: false, bikeFactor };
}
