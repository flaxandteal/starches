import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { outDir, siteFrom } from './fixtures/site.js';

const here = new URL('.', import.meta.url).pathname;

function siteWithTokens(fixture?: string): string {
  const siteDir = siteFrom();
  if (fixture) {
    const theme = join(siteDir, brand.projectFolder, 'theme');
    mkdirSync(theme, { recursive: true });
    cpSync(join(here, 'fixtures', 'site-theme', fixture), theme, { recursive: true });
  }
  return siteDir;
}

const prefix = brand.cssPrefix;

describe('buildUi theme', () => {
  it('writes the default theme when the site has no tokens file', async () => {
    const { theme } = await buildUi({ siteDir: siteWithTokens(), outDir: outDir() });
    expect(basename(theme)).toMatch(new RegExp(`^${brand.slug}-theme-[A-Z0-9]{8}\\.css$`));
    expect(readFileSync(theme, 'utf8')).toContain(`${prefix}-color-text-default:`);
  });

  it("merges the site's overrides into the named theme", async () => {
    const { theme } = await buildUi({ siteDir: siteWithTokens('good'), outDir: outDir(), theme: 'default' });
    const css = readFileSync(theme, 'utf8');
    expect(css).toContain(`${prefix}-color-text-link: #aa0000;`);
    expect(css).toContain(`${prefix}-color-text-link-hover: #7a0000;`);
  });

  it('takes the overrides from theme.tokens in site.yaml', async () => {
    const siteDir = siteFrom();
    writeFileSync(join(siteDir, 'site.yaml'), [
      'theme:',
      '  tokens:',
      '    color:',
      '      text:',
      '        link: { $type: color, $value: "#aa0000" }',
      '',
    ].join('\n'));
    const { theme } = await buildUi({ siteDir, outDir: outDir(), theme: 'default' });
    expect(readFileSync(theme, 'utf8')).toContain(`${prefix}-color-text-link: #aa0000;`);
  });

  it('names an unknown theme and suggests the nearest', async () => {
    await expect(buildUi({ siteDir: siteWithTokens(), outDir: outDir(), theme: 'defualt' })).rejects.toThrow('did you mean "default"?');
  });

  it('suggests the token a mistyped override was meant for', async () => {
    await expect(buildUi({ siteDir: siteWithTokens('typo'), outDir: outDir() })).rejects.toThrow('color.txt.default is not a token; did you mean color.text.default?');
  });

  it('rejects a primitive override and says why', async () => {
    await expect(buildUi({ siteDir: siteWithTokens('primitive'), outDir: outDir() })).rejects.toThrow(/brand\.ink is not a semantic token; a theme overrides semantic tokens only, because/);
  });

  it('fails the build when an override drops text below contrast', async () => {
    await expect(buildUi({ siteDir: siteWithTokens('contrast'), outDir: outDir() })).rejects.toThrow(/color\.text\.default #949494 on color\.surface\.default.*is 2\.86:1, needs 4\.5:1/);
  });
});
