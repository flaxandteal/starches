// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../alizarin-loader', () => ({ slugify: (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-') }));

import { brand } from '../generated/brand';
import { normaliseConfig } from '../generated/config-runtime.js';
import {
  isInitiallyCollapsed,
  parseAssetUrlParams,
  relationsOptions,
  setupSwapLink,
  usesCardRendering,
} from '../asset-config';

const configFrom = (raw: object) => normaliseConfig(raw).config as Parameters<typeof parseAssetUrlParams>[0];

const defaults = [
  { name: 'true', raw: { node_config: { defaultShowFull: true } }, defaultShowFull: true },
  { name: 'false', raw: { node_config: { defaultShowFull: false } }, defaultShowFull: false },
  { name: 'legacy "false" string', raw: { default_show_full_asset: 'false' }, defaultShowFull: false },
  { name: 'unset', raw: {}, defaultShowFull: false },
];
const fullParams = [
  { param: null, publicIfDefault: true },
  { param: '', publicIfDefault: true },
  { param: 'true', public: false },
  { param: 'false', public: true },
  { param: 'yes', public: false },
];

const setUrl = (full: string | null) => {
  const query = full === null ? '?slug=s' : `?slug=s&full=${full}`;
  history.replaceState(null, '', `/${query}`);
};

describe('asset page view choice', () => {
  beforeEach(() => {
    document.body.innerHTML = '<a id="swap-link"></a><a id="swap-link-public" hidden></a>';
  });

  for (const d of defaults) {
    for (const f of fullParams) {
      it(`defaultShowFull ${d.name}, ?full=${f.param}`, () => {
        setUrl(f.param);
        const config = configFrom(d.raw);
        expect(config.asset?.defaultShowFull ?? false).toBe(d.defaultShowFull);
        const expected = f.public ?? !d.defaultShowFull;

        const { slug, publicView } = parseAssetUrlParams(config);
        expect(slug).toBe('s');
        expect(publicView).toBe(expected);

        setupSwapLink(slug, publicView, config);
        const swap = document.querySelector<HTMLAnchorElement>('#swap-link')!;
        expect(swap.getAttribute('href')).toBe(`?slug=s&full=${publicView}`);
        expect(swap.textContent).toBe(publicView ? 'visit full view' : 'visit public view');

        const pub = document.querySelector<HTMLAnchorElement>('#swap-link-public')!;
        if (publicView && d.defaultShowFull) {
          expect(pub.hasAttribute('hidden')).toBe(false);
          expect(pub.getAttribute('href')).toBe('?slug=s&full=true');
        } else {
          expect(pub.hasAttribute('hidden')).toBe(true);
        }
      });
    }
  }

  it('logs a slug that slugify changes and still returns it', () => {
    history.replaceState(null, '', '/?slug=Bad%20Slug');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(parseAssetUrlParams(configFrom({})).slug).toBe('Bad Slug');
    expect(error).toHaveBeenCalledWith('Bad slug');
    error.mockRestore();
  });
});

describe('canonical config reads from Hugo shapes', () => {
  it('reads collapsed nodes', () => {
    const config = configFrom({ node_config: { collapsednodes: ['a-b'] } });
    expect(isInitiallyCollapsed(config, 'a-b')).toBe(true);
    expect(isInitiallyCollapsed(config, 'x')).toBe(false);
  });

  it('reads useCardRendering from the product-slug key', () => {
    expect(usesCardRendering(configFrom({ [brand.slug]: { use_card_rendering: true } }))).toBe(true);
    expect(usesCardRendering(configFrom({}))).toBeFalsy();
  });

  it('reads relations options, and undefined when unset', () => {
    const config = configFrom({ ros_madair: { wasmmodule: 'w.js', indexbaseurl: '/idx', rdfbaseuri: 'urn:x' } });
    expect(relationsOptions(config)).toEqual({ wasmModule: 'w.js', indexBaseUrl: '/idx', rdfBaseUri: 'urn:x' });
    expect(relationsOptions(configFrom({}))).toBeUndefined();
  });
});
