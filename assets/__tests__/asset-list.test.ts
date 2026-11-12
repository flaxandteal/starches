import { describe, expect, it, vi } from 'vitest';

vi.mock('../../packages/record/src/alizarin-loader.ts', () => ({}));

const attack = '<img src=x onerror="window.__xss = 1">';

const record = (name: string) => ({
  asset: { __: { wkrm: { modelName: 'Heritage Asset' } }, getSlug: async () => 'ha-1', getName: async () => name },
  meta: { resourceinstanceid: '1', geometry: null, location: null, title: name },
});

describe('asset list', () => {
  it('shows a record name that holds markup as text', async () => {
    const { renderAssets } = await import('../asset-list');
    const host = document.createElement('div');
    await renderAssets([record(attack)], host);
    const link = host.querySelector('li a');
    expect(link?.textContent).toBe(attack);
    expect(link?.getAttribute('href')).toBe('../asset/?slug=ha-1&full=true');
    expect(host.querySelector('h1')?.textContent).toBe('Heritage Asset');
    expect(host.querySelector('img')).toBeNull();
  });
});
