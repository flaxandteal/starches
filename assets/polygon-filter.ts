import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { FlatbushManager } from './fbwrapper';
import { debugWarn } from './debug';

/** Keeps the results whose point is inside the polygon; points come from the index, and only a result it cannot place calls data(). */
export async function filterByPolygon(results: any[], polygon: any, fb: FlatbushManager | undefined): Promise<any[]> {
  const inside = await Promise.all(results.map(async (r) => {
    try {
      let coordinates = fb?.pointOf(r.id)?.point;
      if (!coordinates) {
        const data = await r.data();
        if (!data.meta?.location) return false;
        const loc = JSON.parse(data.meta.location);
        coordinates = [loc[0], loc[1]];
      }
      return booleanPointInPolygon({ type: 'Point', coordinates }, polygon);
    } catch (e) {
      debugWarn('Error checking point in polygon:', e);
      return false;
    }
  }));
  return results.filter((_, i) => inside[i]);
}
