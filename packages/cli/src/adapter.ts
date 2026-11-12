import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { HUGO_CONFIGS, hugoAdapter } from '@starches/hugo-adapter';
import { plainAdapter } from '@starches/plain-adapter';
import type { InitOptions, InitResult } from './init.js';

export interface BundleOptions {
  siteDir: string;
  out: string;
  components?: string[] | '*';
  theme?: string;
  plugins?: string[];
  /** The module whose `normaliseConfig` the pages run on the config block the generator writes. */
  configNormaliser?: string;
}

/** What a site generator adds to the CLI: its `init` scaffolding and its `build` bundling. */
export interface Adapter {
  name: string;
  init?(siteDir: string, result: InitResult, options: InitOptions): void | Promise<void>;
  /** The default components the site lists in its own config; "*" or undefined means all. */
  components?(siteDir: string): string[] | '*' | undefined;
  /** The built-in theme the site names in its config; undefined means the default. */
  theme?(siteDir: string): string | undefined;
  /** The site's `map.plugins`, paths under its project folder. */
  plugins?(siteDir: string): string[] | undefined;
  bundle?(site: BundleOptions): Promise<void>;
}

const ADAPTERS = [hugoAdapter, plainAdapter];
const ASTRO_CONFIGS = ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'astro.config.cjs'];

/** The adapter named by `flag`, else Hugo if the site has a Hugo config, else plain; an Astro site without a flag throws. */
export function pickAdapter(siteDir: string, flag?: string): Adapter {
  if (flag) {
    const named = ADAPTERS.find((adapter) => adapter.name === flag);
    if (!named) throw new Error(`Unknown adapter: ${flag} (expected ${ADAPTERS.map((adapter) => adapter.name).join(' or ')})`);
    return named;
  }
  if (HUGO_CONFIGS.some((name) => existsSync(join(siteDir, name)))) return hugoAdapter;
  if (ASTRO_CONFIGS.some((name) => existsSync(join(siteDir, name)))) {
    throw new Error("Astro isn't supported yet; use `--adapter plain` for the bundle only.");
  }
  return plainAdapter;
}
