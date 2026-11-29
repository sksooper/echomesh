import type { QuietRoute } from '../api';

/** Czy cicha trasa jest tą samą trasą co najkrótsza (wtedy rysujemy i opisujemy tylko jedną). */
export function isSameRoute(route: QuietRoute): boolean {
  return (
    route.quiet.distanceM === route.direct.distanceM && route.quiet.coordinates.length === route.direct.coordinates.length
  );
}
