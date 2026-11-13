import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts/runtime';
import { filesManifest } from '@starches/ui-build';

/** The manifest `build` would write, for a Hugo test site that renders the partials without building: each name gets the file `<slug>-<name>-HASH.js` (`.css` for the stylesheets) and integrity `sha384-<name>`. */
export function writeBuiltFiles(site: string): Record<string, { file: string; integrity: string }> {
  const files: Record<string, { file: string; integrity: string }> = {};
  for (const name of ['map', 'asset', 'asset-list', 'graph-detail', 'chrome', 'components', 'csp-actions', 'pagefind-wasm-fallback']) {
    files[name] = { file: `${brand.slug}-${name}-HASH.js`, integrity: `sha384-${name}` };
  }
  files.theme = { file: `${brand.slug}-theme-HASH.css`, integrity: 'sha384-theme' };
  files['maplibre-gl'] = { file: 'maplibre-gl-HASH.css', integrity: 'sha384-maplibre-gl' };
  mkdirSync(join(site, 'static'), { recursive: true });
  writeFileSync(join(site, 'static', filesManifest), JSON.stringify(files));
  return files;
}
