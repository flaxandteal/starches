import { describe, expect, it, vi } from 'vitest';
import { createSiteInstance } from '@starches/core';
import { mapRegistry } from '../src/registry.js';
import { runFeatures } from '../src/features.js';

function setup() {
  const instance = createSiteInstance();
  const calls: string[] = [];
  const feature = (name: string, buttons = 0) => ({
    name,
    setup(ctx: any) {
      calls.push(`setup ${name}`);
      for (let i = 0; i < buttons; i++) ctx.addButton({ label: name, icon: 'x', onClick() {} });
      return () => calls.push(`teardown ${name}`);
    },
  });
  const registry = mapRegistry(instance);
  registry.extend('map-feature', feature('draw', 2));
  registry.extend('map-feature', feature('other'));
  const removed: string[] = [];
  const addButton = vi.fn(() => ({ setPressed() {}, remove: () => removed.push('button') }));
  const warn = vi.fn();
  const run = (enabled: Record<string, Record<string, unknown>>) =>
    runFeatures({ map: {} as any, spatial: {} as any, instance, enabled, addButton, warn });
  return { calls, removed, addButton, warn, run, registry };
}

describe('runFeatures', () => {
  it('sets up only the enabled features', async () => {
    const { calls, run } = setup();
    await run({ draw: {} });
    expect(calls).toEqual(['setup draw']);
  });

  it('warns once for an enabled name nothing registered', async () => {
    const { calls, run, warn } = setup();
    await run({ missing: {} });
    expect(calls).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('missing');
  });

  it('runs nothing for an empty list', async () => {
    const { calls, run, addButton } = setup();
    await run({});
    expect(calls).toEqual([]);
    expect(addButton).not.toHaveBeenCalled();
  });

  it('tears down each feature and removes the buttons it added', async () => {
    const { calls, removed, run, addButton } = setup();
    const teardown = await run({ draw: {}, other: {} });
    expect(addButton).toHaveBeenCalledTimes(2);
    teardown();
    expect(calls).toEqual(['setup draw', 'setup other', 'teardown draw', 'teardown other']);
    expect(removed).toEqual(['button', 'button']);
  });

  it('warns for a feature whose setup throws, removes its buttons and still sets up the rest', async () => {
    const { calls, removed, run, warn, registry } = setup();
    registry.extend('map-feature', {
      name: 'broken',
      setup(ctx) {
        ctx.addButton({ label: 'Broken', icon: 'x', onClick() {} });
        throw new Error('no data');
      },
    });
    const teardown = await run({ broken: {}, other: {} });
    expect(warn).toHaveBeenCalledWith('map: feature "broken" failed to set up: no data');
    expect(removed).toEqual(['button']);
    expect(calls).toEqual(['setup other']);
    teardown();
    expect(calls).toEqual(['setup other', 'teardown other']);
  });
});
