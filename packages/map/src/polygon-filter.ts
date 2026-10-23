import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { PolygonFilter } from '@starches/contracts/runtime';

/** Keeps the results whose point is inside the polygon; points come from the index, and only a result it cannot place calls data(). */
export const filterByPolygon: PolygonFilter = async (results, polygon, pointOf) => {
  const inside = await Promise.all(results.map(async (r) => {
    try {
      let coordinates = pointOf(r.id);
      if (!coordinates) {
        const data = await r.data!();
        if (!data.meta?.location) return false;
        const loc = JSON.parse(data.meta.location);
        coordinates = [loc[0], loc[1]];
      }
      return booleanPointInPolygon({ type: 'Point', coordinates }, polygon);
    } catch {
      return false;
    }
  }));
  return results.filter((_, i) => inside[i]);
};
