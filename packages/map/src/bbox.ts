import type { Bbox } from './spatial.js';

/** The bounding box of a GeoJSON geometry, including a geometry collection; kept out of spatial.ts so the record map's preview bundles none of the spatial index's libraries. */
export function geometryBbox(geometry: any): Bbox {
  const box: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const extend = (coords: any) => {
    if (typeof coords[0] !== 'number') {
      for (const inner of coords) extend(inner);
      return;
    }
    box[0] = Math.min(box[0], coords[0]);
    box[1] = Math.min(box[1], coords[1]);
    box[2] = Math.max(box[2], coords[0]);
    box[3] = Math.max(box[3], coords[1]);
  };
  for (const part of geometry.geometries ?? [geometry]) extend(part.coordinates);
  return box;
}
