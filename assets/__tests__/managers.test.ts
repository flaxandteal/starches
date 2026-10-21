import { describe, expect, it, vi } from 'vitest';

describe('managers', () => {
  it('two copies of the module share one instance and its providers', async () => {
    vi.resetModules();
    const first = await import('../managers');
    vi.resetModules();
    const second = await import('../managers');
    expect(second).not.toBe(first);
    expect(second.getSiteInstance()).toBe(first.getSiteInstance());

    const manager = { blankExcept: async () => {}, ensureRegister: async () => true };
    first.resolveMapManagerWith(manager as never);
    expect(await second.getMapManager()).toBe(manager);
  });
});
