import type { PolygonFilter } from '@starches/contracts/runtime';
import type { MapHost } from '../element/host.js';

/** Even-odd ray cast over every ring, so holes are outside. */
function inPolygon([x, y]: [number, number], polygon: GeoJSON.Polygon): boolean {
  let inside = false;
  for (const ring of polygon.coordinates) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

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
      return inPolygon(coordinates, polygon);
    } catch {
      return false;
    }
  }));
  return results.filter((_, i) => inside[i]);
};
