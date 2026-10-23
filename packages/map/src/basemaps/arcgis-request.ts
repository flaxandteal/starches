// ArcGIS REST API URL patterns
const ARCGIS_PATH_PATTERNS = [
  '/arcgis/rest/services/',
  '/ArcGIS/rest/services/',  // some servers use different casing
  '/MapServer',
  '/FeatureServer',
  '/VectorTileServer',
  '/ImageServer',
  '/GeocodeServer'
];

// File extensions that shouldn't get f=json appended
const BINARY_EXTENSIONS = ['.pbf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.mvt'];

function isArcGISRestUrl(url: string): boolean {
  return ARCGIS_PATH_PATTERNS.some(pattern => url.includes(pattern));
}

function isBinaryRequest(url: string): boolean {
  const urlLower = url.toLowerCase();
  return BINARY_EXTENSIONS.some(ext => urlLower.includes(ext));
}

// ArcGIS-specific request transformation.
// ArcGIS server returns HTML by default — f=json forces JSON responses.
// Binary requests (.pbf, .png, etc.) are excluded; JSON endpoints like
// VectorTileServer root (TileJSON), style JSON, and sprite JSON all
// tolerate f=json harmlessly.
export function arcgisTransformRequest(url: string) {
  if (isArcGISRestUrl(url) && !url.includes('f=json') && !isBinaryRequest(url)) {
    const separator = url.includes('?') ? '&' : '?';
    return { url: url + separator + 'f=json' };
  }
}
