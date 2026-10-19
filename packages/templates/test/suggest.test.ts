import { describe, expect, it } from 'vitest';
import { closest } from '../src/suggest.js';

describe('closest', () => {
  it('returns the nearest candidate', () => {
    expect(closest('name_valeu', ['street', 'name_value', 'suburb'])).toBe('name_value');
  });

  it('returns nothing when no candidate is close', () => {
    expect(closest('monument', ['street', 'name_value', 'suburb'])).toBeUndefined();
  });
});
