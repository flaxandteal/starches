import { cpSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brand } from '@starches/contracts';

const here = new URL('.', import.meta.url).pathname;
// Inside the repo, so a site's own code resolves the workspace packages as it would from its install.
const sites = new URL('../../../../node_modules/.cache/', import.meta.url).pathname;

/** A temporary site whose components folder is a copy of a fixture; no fixture gives a site with none. */
export function siteFrom(fixture?: string): string {
  mkdirSync(sites, { recursive: true });
  const siteDir = mkdtempSync(join(sites, 'ui-build-site-'));
  if (fixture) {
    const components = join(siteDir, brand.projectFolder, 'components');
    mkdirSync(components, { recursive: true });
    cpSync(join(here, fixture), components, { recursive: true });
  }
  return siteDir;
}

export function outDir(): string {
  return mkdtempSync(join(tmpdir(), 'ui-build-out-'));
}
