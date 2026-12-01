// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const record = vi.hoisted(() => ({ asset: undefined as unknown }));

vi.mock('@starches/components', () => ({ provideInstance: () => {} }));
vi.mock('@starches/core/page', () => ({
  debugError: () => {},
  getConfig: async () => ({}),
  getSiteInstance: () => ({ has: () => false, provide: () => {} }),
}));
vi.mock('../src/store.js', () => ({
  AssetManager: class {
    async initialize() {}
    async loadAssetFromUrl() {
      if (!record.asset) throw new Error('404 business_data/gone-abc123.json');
      return record.asset;
    }
    async render() {}
    modelNameResolver() {}
  },
  registerDiscovered: () => {},
  setNavigation: () => {},
}));
vi.mock('../src/page-parts.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  formatTimeElements: () => {},
  setupAssetTitle: () => {},
  setupDemoWarning: vi.fn(),
  setupLegacyRecord: async () => null,
  setupRegistryInfo: async () => {},
}));

async function load(url: string) {
  history.replaceState({}, '', url);
  await import('../src/record-page');
  window.dispatchEvent(new Event('DOMContentLoaded'));
}

describe('the record page', () => {
  beforeEach(() => {
    vi.resetModules();
    record.asset = undefined;
  });

  it('says the record was not found when its slug loads nothing', async () => {
    document.body.innerHTML = '<h1 id="asset-title" hidden></h1><div id="asset"></div>';
    await load('?slug=gone-abc123');

    await vi.waitFor(() => expect(document.getElementById('asset-title')!.innerText).toBe('Record not found'));
    expect(document.getElementById('asset-title')!.hidden).toBe(false);
    expect(document.querySelector('#asset [message]')!.getAttribute('message')).toBe('No record matches this link. It may have been removed or renamed.');
  });

  it('writes the full param on load without adding a history entry', async () => {
    record.asset = { meta: { title: 'Abbey', resourceinstanceid: 'r1' }, asset: { __: { wkrm: { modelName: 'Place', graphId: 'g' } }, __has: async () => false } };
    const before = history.length;
    const { setupDemoWarning } = await import('../src/page-parts.js');
    await load('/asset/?slug=abbey&searchTerm=castle');

    await vi.waitFor(() => expect(setupDemoWarning).toHaveBeenCalled());
    await vi.waitFor(() => expect(location.search).toBe('?slug=abbey&searchTerm=castle&full=false'));
    expect(history.length).toBe(before);
  });
});
