// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {} }));

import { buildIconConfig, iconExpression } from './icons.js';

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

describe('iconExpression', () => {
  const config = buildIconConfig({ categories: { 'Big House': { icon: 'home' } } });

  it('matches each category to its pin name, with a fallback last', () => {
    const expression = iconExpression(config);
    expect(expression.slice(0, 2)).toEqual(['match', ['get', 'category']]);
    expect(expression).toContain('category-big-house');
    expect(expression.at(-1)).toBe('category-fallback');
  });

  it('names the selected pins with a suffix', () => {
    const expression = iconExpression(config, true);
    expect(expression).toContain('category-big-house-selected');
    expect(expression.at(-1)).toBe('category-fallback-selected');
  });
});
