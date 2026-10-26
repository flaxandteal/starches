import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brand } from '@starches/contracts';
import { loadSiteFile, SITE_FILE } from '@starches/contracts/site-file';
import { buildTheme } from '@starches/tokens';

/** Writes `<outDir>/<slug>-theme.css` for the named theme plus the site's `tokens`; throws on a bad token or a contrast failure. */
export function writeTheme(siteDir: string, outDir: string, name = 'default'): string {
  const file = `${join(siteDir, SITE_FILE)} tokens`;
  const overrides = loadSiteFile(siteDir).config.tokens;
  let built;
  try {
    built = buildTheme(name, overrides);
  } catch (error) {
    throw new Error(`${overrides ? file : 'theme'}: ${(error as Error).message}`);
  }
  if (built.failures.length > 0) throw new Error(`${file}: contrast check failed:\n${built.failures.join('\n')}`);
  const out = join(outDir, `${brand.slug}-theme.css`);
  writeFileSync(out, built.css);
  return out;
}
