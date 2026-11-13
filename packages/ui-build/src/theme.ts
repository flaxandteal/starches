import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { hashedName } from './files.js';
import { loadSiteFile } from '@starches/contracts/node';
import { buildTheme } from '@starches/tokens';

/** Writes `<outDir>/<slug>-theme-<hash>.css` for the named theme plus the site's `theme.tokens`; throws on a bad token or a contrast failure. */
export function writeTheme(siteDir: string, outDir: string, name = 'default'): string {
  const file = 'site config theme.tokens';
  const overrides = loadSiteFile(siteDir).config.theme?.tokens;
  let built;
  try {
    built = buildTheme(name, overrides);
  } catch (error) {
    throw new Error(`${overrides ? file : 'theme'}: ${(error as Error).message}`);
  }
  if (built.failures.length > 0) throw new Error(`${file}: contrast check failed:\n${built.failures.join('\n')}`);
  const out = join(outDir, hashedName(`${brand.slug}-theme`, '.css', built.css));
  writeFileSync(out, built.css);
  return out;
}
