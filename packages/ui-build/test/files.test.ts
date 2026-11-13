import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brand } from '@starches/contracts';
import { buildUi } from '../src/bundle.js';
import { filesManifest, writeTags } from '../src/files.js';
import { outDir, siteFrom } from './fixtures/site.js';

const slug = brand.slug;
const sha384 = (path: string) => `sha384-${createHash('sha384').update(readFileSync(path)).digest('base64')}`;

describe('the built files manifest', () => {
  it('names every file a page links, each with a content hash and the integrity of its bytes', async () => {
    const out = outDir();
    const { files } = await buildUi({ siteDir: siteFrom(), outDir: out });
    expect(Object.keys(files).sort()).toEqual(['asset', 'asset-list', 'chrome', 'components', 'csp-actions', 'graph-detail', 'map', 'maplibre-gl', 'pagefind-wasm-fallback', 'theme']);
    for (const [name, { file, integrity }] of Object.entries(files)) {
      expect(file).toMatch(new RegExp(`^(${slug}-)?${name}-[A-Z0-9]{8}\\.(js|css)$`));
      expect(integrity).toBe(sha384(join(out, file)));
    }
    expect(JSON.parse(readFileSync(join(out, filesManifest), 'utf8'))).toEqual(files);
  });

  it('gives a file a new name when its source changes, and keeps the others', async () => {
    const siteDir = siteFrom();
    const before = (await buildUi({ siteDir, outDir: outDir() })).files;
    writeFileSync(join(siteDir, 'site.yaml'), 'theme:\n  tokens:\n    color:\n      text:\n        default: "#000000"\n');
    const after = (await buildUi({ siteDir, outDir: outDir() })).files;
    expect(after.theme.file).not.toBe(before.theme.file);
    expect(after.chrome.file).toBe(before.chrome.file);
  });
});

describe('writeTags', () => {
  const files = {
    theme: { file: `${slug}-theme-AAAAAAAA.css`, integrity: 'sha384-theme' },
    'csp-actions': { file: `${slug}-csp-actions-BBBBBBBB.js`, integrity: 'sha384-csp' },
    map: { file: `${slug}-map-CCCCCCCC.js`, integrity: 'sha384-map' },
  };

  it('fills each marked place with the tags, linked relative to the page, and fills it again on the next build', () => {
    const out = outDir();
    mkdirSync(join(out, 'places'));
    const marked = `<head>\n<!-- ${slug} theme csp-actions map --><!-- /${slug} -->\n</head>\n`;
    writeFileSync(join(out, 'index.html'), marked);
    writeFileSync(join(out, 'places', 'index.html'), marked);
    writeTags(out, files);
    const top = readFileSync(join(out, 'index.html'), 'utf8');
    expect(top).toBe([
      '<head>',
      `<!-- ${slug} theme csp-actions map -->`,
      `<link rel="stylesheet" href="${slug}-theme-AAAAAAAA.css" integrity="sha384-theme" crossorigin="anonymous">`,
      `<script src="${slug}-csp-actions-BBBBBBBB.js" integrity="sha384-csp" crossorigin="anonymous"></script>`,
      `<script type="module" src="${slug}-map-CCCCCCCC.js" integrity="sha384-map" crossorigin="anonymous"></script>`,
      `<!-- /${slug} -->`,
      '</head>',
      '',
    ].join('\n'));
    expect(readFileSync(join(out, 'places', 'index.html'), 'utf8')).toContain(`src="../${slug}-map-CCCCCCCC.js"`);
    writeTags(out, { ...files, map: { file: `${slug}-map-DDDDDDDD.js`, integrity: 'sha384-new' } });
    const again = readFileSync(join(out, 'index.html'), 'utf8');
    expect(again).toContain(`<script type="module" src="${slug}-map-DDDDDDDD.js" integrity="sha384-new" crossorigin="anonymous"></script>`);
    expect(again).not.toContain('CCCCCCCC');
  });

  it('fails naming the page and the files it can link when a marker names one the build did not write', () => {
    const out = outDir();
    writeFileSync(join(out, 'index.html'), `<!-- ${slug} graph-detail --><!-- /${slug} -->`);
    expect(() => writeTags(out, files)).toThrow(`${join(out, 'index.html')}: no built file "graph-detail"; the build wrote theme, csp-actions, map`);
  });
});
