import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

vi.mock('maplibre-gl', () => ({ Map: class {}, Marker: class {} }));

import { buildIconConfig } from '../map-icons';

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

describe('generated basemap presets', () => {
  it('regenerating gives no diff', () => {
    const root = resolve(__dirname, '../..');
    const out = join(mkdtempSync(join(tmpdir(), 'basemap-presets-')), 'basemap-presets.js');
    execFileSync('node', ['packages/contracts/scripts/bundle-basemap-presets.mjs', out], { cwd: root });
    expect(readFileSync(out, 'utf8')).toBe(readFileSync(join(root, 'assets/generated/basemap-presets.js'), 'utf8'));
  }, 60000);
});
