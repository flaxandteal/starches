import { brand } from '@starches/contracts/runtime';

// Token path and the value used when no theme sets it, which is what the map drew before tokens.
const PAINT = {
  registerCircleColor: ['map.register.circle-color', '#888888'],
  registerCircleRadius: ['map.register.circle-radius', 6],
  registerStrokeWidth: ['map.register.stroke-width', 10],
  registerStrokeColor: ['map.register.stroke-color', 'rgba(0, 0, 0, 0)'],
  boundaryFillColor: ['map.boundary.fill-color', '#888888'],
  boundaryFillOpacity: ['map.boundary.fill-opacity', 0.4],
  assetFlatCircleColor: ['map.asset-flat.circle-color', '#ff8888'],
  assetFlatCircleRadius: ['map.asset-flat.circle-radius', 12],
  assetFlatStrokeWidth: ['map.asset-flat.stroke-width', 1],
  assetFlatStrokeColor: ['map.asset-flat.stroke-color', '#fff'],
  clusterCircleColor: ['map.cluster.circle-color', '#09549f'],
  clusterCircleRadius: ['map.cluster.circle-radius', 18],
  clusterStrokeWidth: ['map.cluster.stroke-width', 2],
  clusterStrokeColor: ['map.cluster.stroke-color', '#ffffff'],
  clusterTextColor: ['map.cluster.text-color', '#ffffff'],
  assetTextOffsetX: ['map.asset.text-offset-x', 0],
  assetTextOffsetY: ['map.asset.text-offset-y', 1.25],
  drawColor: ['map.draw.color', '#09549f'],
  drawFillOpacity: ['map.draw.fill-opacity', 0.1],
  drawLineWidth: ['map.draw.line-width', 2],
  drawMidpointRadius: ['map.draw.midpoint-radius', 3],
  drawVertexRadius: ['map.draw.vertex-radius', 3],
  drawVertexStrokeRadius: ['map.draw.vertex-stroke-radius', 5],
  drawVertexStrokeColor: ['map.draw.vertex-stroke-color', '#fff'],
  markerColor: ['map.marker.color', '#09549f'],
  markerIconColor: ['map.marker.icon-color', '#ffffff'],
  markerSelectedColor: ['map.marker.selected-color', '#ffffff'],
  markerSelectedIconColor: ['map.marker.selected-icon-color', '#09549f'],
  markerPulseColor: ['map.marker.pulse-color', '#09549f'],
} as const;

export type MapPaint = { [K in keyof typeof PAINT]: (typeof PAINT)[K][1] extends string ? string : number };

/** The token path of each paint value, for checking them against the token build. */
export const paintTokens: string[] = Object.values(PAINT).map(([path]) => path);

/** The custom property a design token is emitted as, e.g. `map.draw.color` to `<cssPrefix>-map-draw-color`. */
export function tokenProperty(path: string): string {
  return `${brand.cssPrefix}-${path.replaceAll('.', '-')}`;
}

/** The map's layer paint values from the design tokens in effect on `element`; an unset token gives the old literal. */
export function readPaint(element: Element): MapPaint {
  const style = getComputedStyle(element);
  const paint: Record<string, string | number> = {};
  for (const [key, [path, fallback]] of Object.entries(PAINT)) {
    const value = style.getPropertyValue(tokenProperty(path)).trim();
    if (!value) paint[key] = fallback;
    else paint[key] = typeof fallback === 'number' ? parseFloat(value) : value;
  }
  return paint as MapPaint;
}

/** Every paint value at its old literal, for code that runs with no element to read. */
export const defaultPaint = Object.fromEntries(Object.entries(PAINT).map(([key, [, fallback]]) => [key, fallback])) as MapPaint;
