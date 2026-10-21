import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { brand } from '@starches/contracts';
import { convertHb, scaffold } from '@starches/templates';
import { siteGraphs } from './init.js';

/** Writes `pages/<slug>.md` for a model unless it exists; returns its path. */
export function templateInit(siteDir: string, model: string): { path: string; created: boolean } {
  const found = siteGraphs(siteDir).find(({ slug }) => slug === model.toLowerCase());
  if (!found) throw new Error(`no model "${model}" in prebuild/graphs/resource_models/`);
  const path = join(siteDir, brand.projectFolder, 'pages', `${found.slug}.md`);
  if (existsSync(path)) return { path, created: false };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, scaffold(found.graph));
  return { path, created: true };
}

/** Converts a Handlebars template to `<name>.md` beside it; returns the path and the report. */
export function templateConvert(file: string, model?: string) {
  const { markdown, report } = convertHb(readFileSync(file, 'utf8'), { model });
  const path = join(dirname(file), `${basename(file, extname(file)).replace(/-hb$/, '')}.md`);
  writeFileSync(path, markdown);
  return { path, report };
}
