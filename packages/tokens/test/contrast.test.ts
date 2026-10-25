import { describe, expect, it } from 'vitest';
import { checkTheme } from '../src/contrast';
import { brand } from '@starches/contracts';
import { buildTokens } from '@starches/tokens';

const onWhite = (colour: string) => checkTheme({ fg: colour, bg: '#ffffff' }, [['fg', 'bg', 4.5]])[0];

describe('checkTheme', () => {
  it('measures the published reference pair #767676 on white as 4.54:1 and passes it', () => {
    const result = onWhite('#767676');
    expect(result.ratio).toBeCloseTo(4.54, 2);
    expect(result.problem).toBeUndefined();
  });

  it('fails #777777 on white against 4.5, naming both tokens, both values and the ratio', () => {
    const result = onWhite('#777777');
    expect(result.ratio).toBeCloseTo(4.48, 2);
    expect(result.problem).toBe('fg #777777 on bg #ffffff is 4.47:1, needs 4.5:1');
  });

  it('gives black on white as 21:1 and reads short hex and rgb() forms', () => {
    expect(onWhite('#000').ratio).toBeCloseTo(21, 5);
    expect(onWhite('rgb(0, 0, 0)').ratio).toBeCloseTo(21, 5);
    expect(onWhite('rgb(0 0 0)').ratio).toBeCloseTo(21, 5);
  });

  it('fails a colour with alpha, since its ratio depends on what is behind it', () => {
    expect(onWhite('rgba(0, 0, 0, 0.5)').problem).toMatch(/foreground fg \(rgba\(0, 0, 0, 0\.5\)\) is not opaque/);
    expect(onWhite('#00000080').problem).toMatch(/is not opaque/);
    expect(onWhite('rgba(0, 0, 0, 1)').problem).toBeUndefined();
  });

  it('fails a value that is not a colour', () => {
    expect(onWhite('red').problem).toMatch(/is not a hex or rgb\(\) colour/);
  });

  it('throws on a pair that names a token the theme does not have', () => {
    expect(() => checkTheme({ fg: '#000' }, [['fg', 'nope', 3]])).toThrow(/unknown token nope/);
  });
});

describe('built-in qld and fira themes', () => {
  it('build with every contrast pair passing, and carry their source colours', () => {
    const { themes } = buildTokens();
    expect(themes.qld.css).toContain(`${brand.cssPrefix}-color-text-link: #09549f;`);
    expect(themes.fira.css).toContain(`${brand.cssPrefix}-color-text-link: #0066a4;`);
    for (const name of ['qld', 'fira']) {
      expect(themes[name].contrast.length).toBeGreaterThan(5);
      expect(themes[name].contrast.filter((pair) => pair.problem)).toEqual([]);
    }
  });
});
