import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildTokens } from '@starches/tokens';

const lit = (value: string | number, type = 'color') => ({ $type: type, $value: value });
const prim = { c: { red: lit('#f00') }, n: lit(2, 'number') };
const sem = { text: lit('{c.red}') };
const comp = { btn: { color: lit('{text}') } };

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
    const { css, tokens } = buildTokens({ primitive: prim, semantic: sem, component: comp });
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
    expect(byPath('map.draw.color')).toMatchObject({ tier: 'component', alias: 'map-default.draw.color', value: '#09549f' });
    expect(byPath('map-default.draw.color')?.alias).toBe('map-raw.draw.color');
    expect(byPath('map-raw.draw.color')?.tier).toBe('primitive');
  });

  it('fails on a broken alias, naming the token', () => {
    expect(() => buildTokens({ primitive: prim, semantic: { text: lit('{c.nope}') }, component: {} })).toThrow(/token text: alias c\.nope does not exist/);
  });

  it('fails on a cycle, naming the token', () => {
    const cycle = { a: lit('{b}'), b: lit('{a}') };
    expect(() => buildTokens({ primitive: {}, semantic: cycle, component: {} })).toThrow(/token a: alias cycle a -> b -> a/);
  });

  it('fails when a component token aliases a primitive', () => {
    expect(() => buildTokens({ primitive: prim, semantic: sem, component: { btn: lit('{c.red}') } })).toThrow(/token btn: .*must alias a semantic token, but c\.red is a primitive/);
  });

  it('fails when a semantic token holds a literal or a primitive holds an alias', () => {
    expect(() => buildTokens({ primitive: prim, semantic: { text: lit('#000') }, component: {} })).toThrow(/token text: a semantic token must alias/);
    expect(() => buildTokens({ primitive: { c: lit('{n}') , n: lit(1, 'number') }, semantic: {}, component: {} })).toThrow(/token c: a primitive token must hold a literal/);
  });
});
