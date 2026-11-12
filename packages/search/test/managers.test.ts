// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getSiteInstance } from '@starches/core/page';
import { getMapManager } from '../src/managers';

describe('managers', () => {
  it('hands the map manager to whoever asks for it on the one site instance', async () => {
    expect(getSiteInstance()).toBe(getSiteInstance());
    const manager = { blankExcept: async () => {}, ensureRegister: async () => true };
    getSiteInstance().provide('mapManager', manager);
    expect(await getMapManager()).toBe(manager);
  });
});
