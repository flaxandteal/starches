import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildTheme } from '@starches/tokens';

const link = (value: string) => ({ color: { text: { link: { $type: 'color', $value: value } } } });
const linkLine = (css: string) => css.split('\n').find((line) => line.includes(`${brand.cssPrefix}-color-text-link:`));

describe('buildTheme', () => {
  it('returns the default theme with no problems when given no overrides', () => {
    const { css, failures } = buildTheme('default');
    expect(css).toContain(`${brand.cssPrefix}-color-text-default:`);
    expect(failures).toEqual([]);
  });

  it('a site override replaces the theme value and nothing else', () => {
    const plain = buildTheme('default').css;
    const { css } = buildTheme('default', link('#aa0000'));
    expect(linkLine(css)).toContain('#aa0000');
    expect(linkLine(plain)).not.toContain('#aa0000');
  });

  it('an unknown theme name suggests the nearest', () => {
    expect(() => buildTheme('defualt')).toThrow('unknown theme "defualt"; did you mean "default"?');
  });

  it('rejects a component token override', () => {
    expect(() => buildTheme('default', { card: { gap: { $type: 'dimension', $value: '1px' } } })).toThrow(/card\.gap is not a semantic token/);
  });

  it('reports a low-contrast override as a failure naming the pair and ratio', () => {
    const { failures } = buildTheme('default', link('#f0f0f0'));
    expect(failures.length).toBeGreaterThan(0);
    expect(failures[0]).toMatch(/color\.text\.link .* on color\.surface\.default .* is \d\.\d+:1, needs 4\.5:1/);
  });

  it('a bare value overrides and resolves in the CSS', () => {
    const { css } = buildTheme('default', { color: { text: { link: '#aa0000' } } });
    expect(linkLine(css)).toContain('#aa0000');
  });

  it('a $value without $type overrides too', () => {
    const { css } = buildTheme('default', { color: { text: { link: { $value: '#aa0000' } } } });
    expect(linkLine(css)).toContain('#aa0000');
  });

  it('a wrong $type still fails with the type mismatch', () => {
    expect(() => buildTheme('default', { color: { text: { link: { $type: 'dimension', $value: '#aa0000' } } } })).toThrow(
      /color\.text\.link is a dimension but the default is a color/,
    );
  });

  it('a bare value at an unknown path suggests the nearest token', () => {
    expect(() => buildTheme('default', { color: { text: { lnk: '#aa0000' } } })).toThrow(/color\.text\.lnk is not a token; did you mean color\.text\.link/);
  });

  it('a bare value where a group is expected says it is a group', () => {
    expect(() => buildTheme('default', { color: '#fff' })).toThrow(/color is a group, not a token/);
  });
});
