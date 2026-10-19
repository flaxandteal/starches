import { describe, expect, it } from 'vitest';
import { brand } from '../src/index.js';

describe('brand', () => {
  it('has a non-empty string for every field', () => {
    const entries = Object.entries(brand);
    expect(entries.length).toBe(10);
    for (const [key, value] of entries) {
      expect(typeof value, key).toBe('string');
      expect(value.length, key).toBeGreaterThan(0);
    }
  });

  it('has an element prefix that makes a valid custom element name', () => {
    expect(brand.elementPrefix).toMatch(/^[a-z][a-z0-9]*$/);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(brand)).toBe(true);
  });
});
