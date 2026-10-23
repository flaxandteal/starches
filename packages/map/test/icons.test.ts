// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {} }));

import { buildIconConfig } from '../src/icons.js';

describe('buildIconConfig', () => {
  it('returns defaults with no params', () => {
    const config = buildIconConfig();
    expect(config.defaultIcon).toBe('place');
    expect(config.defaultColor).toBeTruthy();
    expect(Object.keys(config.categories).length).toBeGreaterThan(0);
  });

  it('overrides defaults and merges categories over the built-in ones', () => {
    const builtIn = buildIconConfig().categories;
    const firstKey = Object.keys(builtIn)[0];
    const config = buildIconConfig({
      defaultIcon: 'star',
      defaultColor: '#123456',
      categories: { [firstKey]: { icon: 'custom' }, Extra: { icon: 'extra' } }
    });
    expect(config.defaultIcon).toBe('star');
    expect(config.defaultColor).toBe('#123456');
    expect(config.categories[firstKey].icon).toBe('custom');
    expect(config.categories.Extra.icon).toBe('extra');
    expect(Object.keys(config.categories).length).toBe(Object.keys(builtIn).length + 1);
  });
});
