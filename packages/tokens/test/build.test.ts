import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildTokens } from '@starches/tokens';

const lit = (value: string | number, type = 'color') => ({ $type: type, $value: value });
const prim = { c: { red: lit('#f00') }, n: lit(2, 'number') };
const sem = { text: lit('{c.red}') };
const comp = { btn: { color: lit('{text}') } };
const bare = { pairs: [], themes: {} };

describe('buildTokens', () => {
  it('starts every property with the brand prefix and emits card.gap', () => {
    const { css, tokens } = buildTokens();
    const names = [...css.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]);
    expect(names.length).toBe(tokens.length);
    expect(names.length).toBeGreaterThan(100);
    expect(names.every((n) => n.startsWith(`${brand.cssPrefix}-`))).toBe(true);
    expect(names).toContain(`${brand.cssPrefix}-card-gap`);
  });

  it('emits an alias as var() and resolves it in tokens', () => {
    const { css, tokens } = buildTokens({ ...bare, primitive: prim, semantic: sem, component: comp });
    const p = brand.cssPrefix;
    expect(css).toContain(`  ${p}-btn-color: var(${p}-text);`);
    expect(css).toContain(`  ${p}-c-red: #f00;`);
    expect(tokens.find((t) => t.path === 'btn.color')).toMatchObject({ value: '#f00', alias: 'text', tier: 'component' });
  });

  it('lists tokens in sorted order', () => {
    const names = buildTokens().tokens.map((t) => t.name);
    expect(names).toEqual([...names].sort());
  });

  it('gives each map value a primitive, a semantic and a component token', () => {
    const { tokens } = buildTokens();
    const byPath = (path: string) => tokens.find((t) => t.path === path);
    expect(byPath('map.draw.color')).toMatchObject({ tier: 'component', alias: 'map-default.draw.color', value: '#24575c' });
    expect(byPath('map-default.draw.color')?.alias).toBe('map-raw.draw.color');
    expect(byPath('map-raw.draw.color')?.tier).toBe('primitive');
  });

  it('gives every page chrome colour token a contrast pair', () => {
    const { themes, tokens } = buildTokens();
    const chrome = ['header', 'footer', 'breadcrumb', 'page-header', 'tabs', 'accordion', 'media', 'button'];
    const colours = tokens.filter((t) => t.type === 'color' && chrome.includes(t.path.split('.')[0])).map((t) => t.path);
    const paired = new Set(themes.default.contrast.flatMap((pair) => [pair.foreground, pair.background]));
    expect(colours.length).toBeGreaterThan(25);
    expect(colours.filter((path) => !paired.has(path))).toEqual([]);
  });

  it('fails on a broken alias, naming the token', () => {
    expect(() => buildTokens({ ...bare, primitive: prim, semantic: { text: lit('{c.nope}') }, component: {} })).toThrow(/token text: alias c\.nope does not exist/);
  });

  it('fails on a cycle, naming the token', () => {
    const cycle = { a: lit('{b}'), b: lit('{a}') };
    expect(() => buildTokens({ ...bare, primitive: {}, semantic: cycle, component: {} })).toThrow(/token a: alias cycle a -> b -> a/);
  });

  it('fails when a component token aliases a primitive', () => {
    expect(() => buildTokens({ ...bare, primitive: prim, semantic: sem, component: { btn: lit('{c.red}') } })).toThrow(/token btn: .*must alias a semantic token, but c\.red is a primitive/);
  });

  it('fails when a semantic token holds a literal or a primitive holds an alias', () => {
    expect(() => buildTokens({ ...bare, primitive: prim, semantic: { text: lit('#000') }, component: {} })).toThrow(/token text: a semantic token must alias/);
    expect(() => buildTokens({ ...bare, primitive: { c: lit('{n}') , n: lit(1, 'number') }, semantic: {}, component: {} })).toThrow(/token c: a primitive token must hold a literal/);
  });

  it('ships the default theme only', () => {
    expect(Object.keys(buildTokens().themes)).toEqual(['default']);
  });

  it('builds every theme as a complete file that differ only in values', () => {
    const { themes } = buildTokens({ themes: { fixture: { color: { text: { default: lit('#0b0c0c') } } } } });
    const names = (css: string) => [...css.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]);
    expect(Object.keys(themes)).toEqual(['default', 'fixture']);
    expect(names(themes.fixture.css)).toEqual(names(themes.default.css));
    expect(themes.fixture.css).toContain(`  ${brand.cssPrefix}-color-text-default: #0b0c0c;`);
    expect(themes.default.css).toContain(`  ${brand.cssPrefix}-color-text-default: var(${brand.cssPrefix}-brand-ink);`);
    for (const theme of Object.values(themes)) {
      expect(theme.contrast.length).toBeGreaterThan(5);
      expect(theme.contrast.every((pair) => pair.ratio !== null && pair.ratio >= pair.minimum)).toBe(true);
    }
  });

  it('fails the build when a theme sets text.muted to #999999, naming the token, values and ratio', () => {
    const muted = { color: { text: { muted: lit('#999999') }, surface: { default: lit('#ffffff') } } };
    expect(() => buildTokens({ themes: { grey: muted } })).toThrow(
      /theme grey: color\.text\.muted #999999 on color\.surface\.default #ffffff is 2\.84:1, needs 4\.5:1/,
    );
  });

  it('fails a theme file that holds a primitive or a component token', () => {
    expect(() => buildTokens({ themes: { t: { brand: { ink: lit('#000') } } } })).toThrow(/theme t: brand\.ink is not a semantic token/);
    expect(() => buildTokens({ themes: { t: { card: { gap: lit('1rem', 'dimension') } } } })).toThrow(/theme t: card\.gap is not a semantic token/);
  });

  it('fails a theme override that aliases something other than a primitive', () => {
    expect(() => buildTokens({ themes: { t: { color: { text: { muted: lit('{color.text.default}') } } } } })).toThrow(/theme t: color\.text\.muted must alias a primitive/);
  });
});
