import { describe, expect, it } from 'vitest';
import { CONTRACTS_VERSION } from '../src/index.js';

describe('contracts', () => {
  it('exposes a positive integer version', () => {
    expect(Number.isInteger(CONTRACTS_VERSION)).toBe(true);
    expect(CONTRACTS_VERSION).toBeGreaterThan(0);
  });
});
