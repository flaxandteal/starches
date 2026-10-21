import { describe, expect, it, vi } from 'vitest';
import type { SitePlugin } from '@starches/contracts/runtime';
import { createSiteInstance } from '../src/create-instance.js';

function plugin(overrides: Partial<SitePlugin> = {}): SitePlugin {
  return { name: 'p', version: '1.0.0', requires: { contracts: '1' }, configSchema: {}, setup: vi.fn(), ...overrides };
}

function withErrors() {
  const core = createSiteInstance();
  const errors: Error[] = [];
  core.on('error', (e) => errors.push(e));
  return { core, errors };
}

describe('use', () => {
  it('runs setup with an instance that can extend', () => {
    const { core, errors } = withErrors();
    const loader = { type: 'x', load: vi.fn() };
    core.use(plugin({ setup: (c) => c.extend('overlay-type', loader) }));
    expect(core.extensions('overlay-type')).toEqual([loader]);
    expect(errors).toEqual([]);
  });

  it('refuses a plugin that needs another contracts major', () => {
    const { core, errors } = withErrors();
    const p = plugin({ requires: { contracts: '2' } });
    core.use(p);
    expect(p.setup).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('contracts');
  });

  it('runs setup once for the same name and version, without an error', () => {
    const { core, errors } = withErrors();
    const p = plugin();
    core.use(p);
    core.use(plugin({ setup: p.setup }));
    expect(p.setup).toHaveBeenCalledTimes(1);
    expect(errors).toEqual([]);
  });

  it('reports the same name at another version', () => {
    const { core, errors } = withErrors();
    const second = plugin({ version: '2.0.0' });
    core.use(plugin());
    core.use(second);
    expect(second.setup).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
  });

  it('turns a throwing setup into an error and keeps working', () => {
    const { core, errors } = withErrors();
    core.use(plugin({ name: 'bad', setup: () => { throw new Error('boom'); } }));
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('boom');
    const good = plugin({ name: 'good' });
    core.use(good);
    expect(good.setup).toHaveBeenCalledTimes(1);
  });

  it('turns a rejecting async setup into an error', async () => {
    const { core, errors } = withErrors();
    core.use(plugin({ setup: async () => { throw new Error('late'); } }));
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('late');
  });
});

describe('extensions', () => {
  it('keeps registration order', () => {
    const core = createSiteInstance();
    const a = { id: 'a', run: vi.fn() };
    const b = { id: 'b', run: vi.fn() };
    core.extend('detail-action', a);
    core.extend('detail-action', b);
    expect(core.extensions('detail-action')).toEqual([a, b]);
  });

  it('returns an empty list for an unused point', () => {
    expect(createSiteInstance().extensions('map-control')).toEqual([]);
  });
});
