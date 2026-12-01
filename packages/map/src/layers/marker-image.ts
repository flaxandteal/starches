import { Map, Marker } from 'maplibre-gl';

// Marker dimensions (MapLibre default marker)
export const MARKER_WIDTH = 27;
export const MARKER_HEIGHT = 41;

let cachedMarkerSvg: string | null = null;

export function getMarkerSvg(): string {
  if (cachedMarkerSvg) {
    return cachedMarkerSvg;
  }

  const marker = new Marker();
  const markerSvg = marker._element.firstChild as SVGElement;
  cachedMarkerSvg = new XMLSerializer().serializeToString(markerSvg);
  marker.remove();
  return cachedMarkerSvg;
}

/** Convert SVG string to an Image suitable for MapLibre */
export async function svgToImage(svg: string, width: number, height: number): Promise<HTMLImageElement> {
  const img = new Image(width, height);
  img.src = `data:image/svg+xml;base64,${btoa(svg)}`;
  await img.decode();
  return img;
}

/** Registers the default MapLibre marker as the image `marker-new`. */
export async function addMarkerImage(map: Map): Promise<void> {
  if (map.hasImage('marker-new')) return;
  map.addImage('marker-new', await svgToImage(getMarkerSvg(), MARKER_WIDTH, MARKER_HEIGHT));
}
