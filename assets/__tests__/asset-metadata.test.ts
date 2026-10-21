import { describe, expect, it } from 'vitest';
import { geometryFromMetadata, withMetadataFallback } from '../asset-geometry';

const collection = { features: [{ geometry: { type: 'Point', coordinates: [-5.9, 54.6] } }] };
const raw = { geometry: JSON.stringify(collection), location: '[-5.9,54.6]' };
const expected = { geometry: collection, location: [-5.9, 54.6] };

describe('asset geometry from record metadata', () => {
  it('reads a plain object', () => {
    expect(geometryFromMetadata(raw)).toEqual(expected);
  });

  it('reads a Map, which is what alizarin returns', () => {
    expect(geometryFromMetadata(new Map(Object.entries(raw)))).toEqual(expected);
  });

  it('gives null for bad JSON, a bad location, or no metadata', () => {
    const none = { geometry: null, location: null };
    expect(geometryFromMetadata({ geometry: '{nope', location: 'x' })).toEqual(none);
    expect(geometryFromMetadata({ location: '[1,2,3]' }).location).toBeNull();
    expect(geometryFromMetadata(undefined)).toEqual(none);
  });

  it('falls back to the metadata without location_data', () => {
    expect(withMetadataFallback(false, { geometry: null, location: null }, raw)).toEqual(expected);
  });

  it('keeps location_data and ignores the metadata when present', () => {
    const polygon = { geometry: { type: 'polygon' }, location: [1, 2] as [number, number] };
    expect(withMetadataFallback(true, polygon, raw)).toBe(polygon);
  });
});
