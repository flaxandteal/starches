import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { defaultComponents } from '@starches/components';
import type { Plugin } from 'esbuild';

export interface FoundOverride {
  name: string;
  html?: string;
  css?: string;
  /** True when no default component has this name, so the override defines a new element. */
  isNew: boolean;
}

const VALID_NAME = /^[a-z][a-z0-9-]*$/;
const MODULE_ID = `${brand.slug}:overrides`;

/** Reads `<siteDir>/<projectFolder>/components/*.html|.css`; throws naming any file it cannot use. */
export function findOverrides(siteDir: string): FoundOverride[] {
  const dir = join(siteDir, brand.projectFolder, 'components');
  if (!existsSync(dir)) return [];
  const byName = new Map<string, FoundOverride>();
  for (const file of readdirSync(dir).sort()) {
    const ext = extname(file);
    if (ext !== '.html' && ext !== '.css') continue;
    const name = file.slice(0, -ext.length);
    if (!VALID_NAME.test(name)) {
      throw new Error(`${join(dir, file)}: "${name}" is not a valid component name (use lowercase letters, digits and hyphens, starting with a letter)`);
    }
    const found = byName.get(name) ?? { name, isNew: !defaultComponents.includes(name) };
    found[ext === '.html' ? 'html' : 'css'] = readFileSync(join(dir, file), 'utf8');
    byName.set(name, found);
  }
  for (const found of byName.values()) {
    if (found.isNew && found.html === undefined) {
      throw new Error(`${join(dir, `${found.name}.css`)}: no ${found.name}.html and no default component of that name, so this stylesheet would do nothing`);
    }
  }
  return [...byName.values()];
}

function overridesModule(overrides: FoundOverride[]): string {
  const lines = ["import { registerOverride, definePlain } from '@starches/components';"];
  for (const { name, html, css, isNew } of overrides) {
    lines.push(`registerOverride(${JSON.stringify(name)}, ${JSON.stringify({ html, css })});`);
    if (isNew) lines.push(`definePlain(${JSON.stringify(name)});`);
  }
  return lines.join('\n');
}

/** esbuild plugin that resolves `<slug>:overrides` to code registering each override. */
export function overridesPlugin(overrides: FoundOverride[], resolveDir: string): Plugin {
  return {
    name: 'overrides',
    setup(build) {
      build.onResolve({ filter: /^[^/.][^/]*:overrides$/ }, (args) =>
        args.path === MODULE_ID ? { path: MODULE_ID, namespace: 'overrides' } : undefined,
      );
      build.onLoad({ filter: /.*/, namespace: 'overrides' }, () => ({
        contents: overridesModule(overrides),
        resolveDir,
      }));
    },
  };
}
