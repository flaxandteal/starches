export type AssetGeometry = { geometry: any; location: [number, number] | null };

function parseJson(value: unknown): any {
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

// Geometry and location from the builder's record metadata (JSON strings, as a Map or plain object); bad JSON gives null.
export function geometryFromMetadata(metadata: unknown): AssetGeometry {
  const get = (key: string) => (metadata instanceof Map ? metadata.get(key) : (metadata as any)?.[key]);
  const location = parseJson(get('location'));
  return {
    geometry: parseJson(get('geometry')),
    location: Array.isArray(location) && location.length === 2 ? (location as [number, number]) : null,
  };
}

// The metadata is used only without location_data: with it, the builder may have trimmed geometry to a point.
export function withMetadataFallback(hasLocationData: boolean, current: AssetGeometry, metadata: unknown): AssetGeometry {
  return hasLocationData ? current : geometryFromMetadata(metadata);
}
