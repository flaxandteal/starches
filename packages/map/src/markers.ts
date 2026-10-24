import type { FeatureCollection } from 'geojson';
import type { FlatbushManager } from './flatbush-manager.js';

/** Fills fg with a marker per located result; only results the index cannot place call data(). */
export async function buildMarkers(fg: FeatureCollection, results: any[], fb: FlatbushManager | undefined, maxMapPoints: number, makeSearchQuery: (path: string) => Promise<string>, debugError: (...args: unknown[]) => void): Promise<FeatureCollection> {
  const keyOf = (marker: { properties: any }) => marker.properties.hash ?? marker.properties.slug;
  const visibleIds = new Set(fg.features.map(keyOf).filter(key => key));
  let fetches = 0;
  const promises = await Promise.all(results.map(async r => {
    try {
      const located = fb?.pointOf(r.id);
      if (located) {
        if (!visibleIds.has(r.id)) {
          fg.features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: located.point },
            properties: { hash: r.id, category: located.category },
          });
        }
        visibleIds.delete(r.id);
        return true;
      }
      if (fetches >= maxMapPoints) return true;
      fetches++;
      const re = await r.data();
      if (re.meta.location) {
        const loc = JSON.parse(re.meta.location);
        const slug = re.meta.slug;
        if (loc && !visibleIds.has(slug)) {
          fg.features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [loc[0], loc[1]] },
            properties: {
              slug,
              title: re.meta.title,
              description: re.meta.rawContent,
              url: await makeSearchQuery(re.url),
              category: JSON.parse(re.meta.Category || "[]")[0] || null,
            },
          });
        }
        visibleIds.delete(slug);
      }
      return true;
    } catch (e) {
      return null;
    }
  }));
  const failed = promises.filter(p => p === null).length;
  if (failed > 0) {
    debugError("Some results could not be retrieved:", failed);
  }
  fg.features = fg.features.filter(marker => !visibleIds.has(keyOf(marker)));
  return fg;
}
