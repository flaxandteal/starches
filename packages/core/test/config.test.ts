// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { brand } from '@starches/contracts/runtime';
import { normaliseConfig } from '@starches/hugo-adapter/config';

const debugWarn = vi.fn();
vi.mock('../src/page/debug', () => ({ debugWarn: (...args: any[]) => debugWarn(...args), debug: () => {}, debugError: () => {}, isDebug: true }));

const globals = window as any;
const baseConfigGlobal = `${brand.slug.toUpperCase()}_BASE_CONFIGURATION`;

function addBlock(config: object) {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = brand.configElementId;
  script.textContent = JSON.stringify(config);
  document.body.append(script);
}

async function loadConfig() {
  const { startConfig } = await import('../src/page/config');
  startConfig(normaliseConfig);
  const { getConfig } = await import('../src/page/managers');
  window.dispatchEvent(new Event('DOMContentLoaded'));
  return getConfig();
}

describe('config reader', () => {
  beforeEach(() => {
    vi.resetModules();
    delete globals[baseConfigGlobal];
    debugWarn.mockClear();
    document.body.innerHTML = '';
  });
  afterEach(() => vi.restoreAllMocks());

  it('reads and normalises the JSON block', async () => {
    addBlock({ minsearchzoom: 7, map_config: { pitch: 30 }, [`${brand.slug}_config`]: { maxmappoints: 99 } });
    const config = await loadConfig();
    expect(config).toMatchObject({ minSearchZoom: 7, maxMapPoints: 99, map: { pitch: 30 } });
    expect(debugWarn).not.toHaveBeenCalled();
  });

  it('falls back to data-config with a deprecation warning', async () => {
    document.body.innerHTML = `<div id="${brand.slug}-base-configuration" data-config='{"maxmappoints": 42}'></div>`;
    const config = await loadConfig();
    expect(config.maxMapPoints).toBe(42);
    expect(debugWarn).toHaveBeenCalledWith(expect.stringContaining('deprecated'));
  });

  it('falls back to the window global', async () => {
    globals[baseConfigGlobal] = '{"minsearchlength": 2}';
    const config = await loadConfig();
    expect(config.minSearchLength).toBe(2);
    expect(debugWarn).toHaveBeenCalledWith(expect.stringContaining('deprecated'));
  });

  it('warns about an unknown key and still resolves', async () => {
    addBlock({ map: { defaultbasemap: 'osm', wat: 1 }, minsearchzoom: 8 });
    const config = await loadConfig();
    expect(debugWarn).toHaveBeenCalledWith('config: map.wat: unknown key');
    expect(config.minSearchZoom).toBe(8);
  });

  it('resolves with defaults when the block is not JSON', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const script = document.createElement('script');
    script.type = 'application/json';
    script.id = brand.configElementId;
    script.textContent = '{nope';
    document.body.append(script);
    const config = await loadConfig();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('not valid JSON'), expect.anything());
    expect(config.minSearchZoom).toBe(10);
  });

  it('applies schema defaults when the block is empty', async () => {
    addBlock({});
    const config = await loadConfig();
    expect(config).toMatchObject({
      minSearchZoom: 10,
      minSearchLength: 4,
      maxMapPoints: 300,
      allowSearchContext: true,
      hasSearch: false,
    });
  });

  it('hasSearch comes from the page marker', async () => {
    addBlock({});
    document.body.insertAdjacentHTML('beforeend', `<div id="${brand.slug}-has-search"></div>`);
    expect((await loadConfig()).hasSearch).toBe(true);
  });
});
