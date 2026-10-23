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
    const plain = buildTheme('public-sector').css;
    const { css } = buildTheme('public-sector', link('#aa0000'));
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
});
