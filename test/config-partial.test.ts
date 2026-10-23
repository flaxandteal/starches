// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const hasHugo = spawnSync('hugo', ['version']).status === 0;
if (!hasHugo && process.env.CI) throw new Error('hugo is required in CI to test the config partial');

const work = mkdtempSync(path.join(tmpdir(), 'config-partial-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const brand = JSON.parse(readFileSync(path.join(root, 'data/brand.json'), 'utf8'));

// Builds a one-page site that renders only the config partial, and returns the parsed config block.
function renderConfig(name: string, params: string): Record<string, any> {
  const site = path.join(work, name);
  mkdirSync(path.join(site, 'data'), { recursive: true });
  const partial = `partials/${brand.projectFolder}/config.html`;
  mkdirSync(path.dirname(path.join(site, 'layouts', partial)), { recursive: true });
  cpSync(path.join(root, 'data/brand.json'), path.join(site, 'data/brand.json'));
  cpSync(path.join(root, 'adapters/hugo/layouts', partial), path.join(site, 'layouts', partial));
  writeFileSync(
    path.join(site, 'layouts/index.html'),
    `{{ partial "${brand.projectFolder}/config.html" . }}`
  );
  writeFileSync(path.join(site, 'hugo.yaml'), `baseURL: http://localhost/\ndisableKinds: [taxonomy, term, RSS, sitemap, robotsTXT, 404]\nparams:\n${params}\n`);
  const out = path.join(site, 'public');
  execFileSync('hugo', ['--source', site, '--destination', out, '--quiet']);
  const html = readFileSync(path.join(out, 'index.html'), 'utf8');
  const match = html.match(new RegExp(`id="${brand.configElementId}">(.*?)</script>`));
  if (!match) throw new Error(`no config block in ${html}`);
  return JSON.parse(match[1]);
}

describe.skipIf(!hasHugo)('config partial node config', () => {
  it('nodeConfig reaches the block as node_config', () => {
    const config = renderConfig('camel', '  nodeConfig:\n    collapsedNodes: [a-1]');
    expect(config.node_config.collapsednodes).toEqual(['a-1']);
  });

  it('node_config still works', () => {
    const config = renderConfig('snake', '  node_config:\n    collapsedNodes: [a-1]');
    expect(config.node_config.collapsednodes).toEqual(['a-1']);
  });

  it('node_config wins key by key over nodeConfig', () => {
    const config = renderConfig(
      'both',
      '  nodeConfig:\n    collapsedNodes: [a-1]\n    defaultShowFull: true\n  node_config:\n    collapsedNodes: [b-2]'
    );
    expect(config.node_config).toEqual({ collapsednodes: ['b-2'], defaultshowfull: true });
  });

  it('no node config, no key', () => {
    const config = renderConfig('none', '  unrelated: x');
    expect(config.is_production).toBeDefined();
    expect(config).not.toHaveProperty('node_config');
  });
});
