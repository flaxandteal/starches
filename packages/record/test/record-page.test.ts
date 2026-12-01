// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('@starches/components', () => ({ provideInstance: () => {} }));
vi.mock('@starches/core/page', () => ({
  debugError: () => {},
  getConfig: async () => ({}),
  getSiteInstance: () => ({ has: () => false }),
}));
vi.mock('../src/store.js', () => ({
  AssetManager: class {
    async initialize() {}
    async loadAssetFromUrl() {
      throw new Error('404 business_data/gone-abc123.json');
    }
  },
  registerDiscovered: () => {},
  setNavigation: () => {},
}));

describe('the record page', () => {
  it('says the record was not found when its slug loads nothing', async () => {
    document.body.innerHTML = '<h1 id="asset-title" hidden></h1><div id="asset"></div>';
    history.replaceState({}, '', '?slug=gone-abc123');
    await import('../src/record-page');
    window.dispatchEvent(new Event('DOMContentLoaded'));

    await vi.waitFor(() => expect(document.getElementById('asset-title')!.innerText).toBe('Record not found'));
    expect(document.getElementById('asset-title')!.hidden).toBe(false);
    expect(document.querySelector('#asset [message]')!.getAttribute('message')).toBe('No record matches this link. It may have been removed or renamed.');
  });
});
