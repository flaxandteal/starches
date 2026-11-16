import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { PolygonFilter } from '@starches/contracts/runtime';
import type { MapHost } from '../element/host.js';

/** Keeps the results whose point is inside the polygon; points come from the index, and only a result it cannot place reads its card. */
export const createPolygonFilter = (cards: MapHost['cards']): PolygonFilter => async (results, polygon, pointOf) => {
  const inside = await Promise.all(results.map(async (r) => {
    try {
      let coordinates = pointOf(r.id);
      if (!coordinates) {
        const card = await cards.get(r.id);
        if (!card.location) return false;
        const loc = JSON.parse(card.location);
        coordinates = [loc[0], loc[1]];
      }
      return booleanPointInPolygon({ type: 'Point', coordinates }, polygon);
    } catch {
      return false;
    }
  }));
  return results.filter((_, i) => inside[i]);
};
