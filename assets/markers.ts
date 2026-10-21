import type { FeatureCollection } from 'geojson';
import { makeSearchQuery } from './searchContext';
import { refForHash } from './ids';
import { debugError } from './debug';
import type { FlatbushManager } from './fbwrapper';

/** Fills fg with a marker per located result; only results the index cannot place call data(). */
export async function buildMarkers(fg: FeatureCollection, results: any[], fb: FlatbushManager | undefined, maxMapPoints: number): Promise<FeatureCollection> {
  const visibleIds = new Set(fg.features.map(marker => marker.properties.slug).filter(marker => marker));
  const promises = await Promise.all(results.slice(0, maxMapPoints).map(async r => {
    try {
      const located = fb?.pointOf(r.id);
      const ref = located && await refForHash(r.id);
      if (located && ref) {
        if (!visibleIds.has(ref.slug)) {
          fg.features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: located.point },
            properties: { slug: ref.slug, hash: r.id, category: located.category },
          });
        }
        visibleIds.delete(ref.slug);
        return true;
      }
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
  fg.features = fg.features.filter(marker => !(marker.properties.slug && visibleIds.has(marker.properties.slug)));
  return fg;
}
