import { CONTRACTS_VERSION } from '@starches/contracts/runtime';
import { describe, expect, it } from 'vitest';
import { CORE_CONTRACTS_VERSION } from '../src/index.js';

describe('core entry', () => {
  it('re-exports the contracts version', () => {
    expect(CORE_CONTRACTS_VERSION).toBe(CONTRACTS_VERSION);
    expect(Number.isInteger(CORE_CONTRACTS_VERSION)).toBe(true);
    expect(CORE_CONTRACTS_VERSION).toBeGreaterThan(0);
  });
});
