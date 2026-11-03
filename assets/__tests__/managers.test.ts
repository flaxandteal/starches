import { describe, expect, it } from 'vitest';
import { getMapManager, getSiteInstance, resolveMapManagerWith } from '../managers';

describe('managers', () => {
  it('hands the map manager to whoever asks for it on the one site instance', async () => {
    expect(getSiteInstance()).toBe(getSiteInstance());
    const manager = { blankExcept: async () => {}, ensureRegister: async () => true };
    resolveMapManagerWith(manager as never);
    expect(await getMapManager()).toBe(manager);
  });
});
