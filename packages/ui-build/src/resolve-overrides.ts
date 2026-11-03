import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brand } from '@starches/contracts';

export interface FoundOverride {
  name: string;
  html?: string;
  css?: string;
  /** True when no default component has this name, so the override defines a new element. */
  isNew: boolean;
}

/** Each component a site can list, to its module as `<package folder>/<file stem under src>`. */
export const componentModules: Record<string, string> = {
  'result-card': 'components/result-card',
  'result-list': 'components/result-list',
  'result-count': 'components/result-count',
  notice: 'components/notice',
  credit: 'components/credit',
  map: 'map/map-element',
  'map-features': 'map/map-features',
  section: 'components/section',
  accordion: 'components/accordion',
  nodegroup: 'components/nodegroup',
  field: 'components/field',
  'asset-page': 'components/asset-page',
  'record-content': 'components/record-content',
  'record-tabs': 'components/record-tabs',
  'record-section': 'components/record-section',
  'search-trail': 'components/search-trail',
  'result-pager': 'components/result-pager',
  'image-gallery': 'components/image-gallery',
  relations: 'components/relations',
  'pdf-export': 'components/pdf-export',
  'map-popup': 'components/map-popup',
  figure: 'components/figure',
  'image-grid': 'components/image-grid',
  video: 'components/video',
  'skip-link': 'components/skip-link',
  'site-header': 'components/site-header',
  breadcrumbs: 'components/breadcrumbs',
  'page-header': 'components/page-header',
  'site-footer': 'components/site-footer',
};

/** Libraries the site installs itself, so the components bundle leaves them out. */
export const siteProvided = ['html-to-pdfmake', '@mapbox/mapbox-gl-draw', 'swiper', 'swiper/*', '@esri/maplibre-arcgis'];

/** Components shipped when a site lists none; the map is left out because it brings MapLibre. */
export const defaultComponents = ['result-card', 'result-list', 'result-count', 'notice', 'credit', 'section', 'accordion', 'nodegroup', 'field', 'asset-page', 'record-content', 'record-tabs', 'record-section', 'search-trail', 'result-pager', 'figure', 'image-grid', 'video', 'skip-link', 'site-header', 'breadcrumbs', 'page-header', 'site-footer'];

const VALID_NAME = /^[a-z][a-z0-9-]*$/;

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
    const found = byName.get(name) ?? { name, isNew: !defaultComponents.includes(name) && name !== 'map-popup' };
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

/** One `<template data-<slug>="name">` per component, its stylesheet in a leading `<style>`; the Hugo partial emits the same text. */
export function templatesHtml(overrides: FoundOverride[]): string {
  const templates: string[] = [];
  for (const { name, html = '', css } of overrides) {
    if (html.includes('</template>') || (css ?? '').includes('</template>')) {
      throw new Error(`component "${name}" contains </template>, which would end its page template early`);
    }
    const style = css === undefined ? '' : `<style>${css}</style>`;
    templates.push(`<template data-${brand.slug}="${name}">${style}${html}</template>`);
  }
  return templates.join('\n');
}

const FIXED_CARD_FIELDS = ['title', 'url', 'excerpt', 'thumbnailUrl', 'thumbnailAltText', 'slug', 'location'];
const BOUND_FIELD = /data-(?:field|each|if)="([^"]*)"/g;

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + swap);
    }
    previous = row;
  }
  return previous[b.length];
}

function closest(name: string, candidates: string[]): string | undefined {
  const limit = Math.max(2, Math.floor(name.length / 3));
  let best: string | undefined;
  let bestDistance = limit + 1;
  for (const candidate of candidates) {
    const d = distance(name, candidate);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

/** Warns when a `result-card.html` override binds a name that is neither a fixed card field nor in any model's card schema in the manifest; a site's `cardData` may supply it. */
export function checkCardFields(siteDir: string, overrides: FoundOverride[], manifestPath: string, warn: (message: string) => void = console.warn): void {
  const html = overrides.find((o) => o.name === 'result-card')?.html;
  if (html === undefined) return;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { models?: Record<string, { card?: { name: string }[] }> };
  const known = new Set(FIXED_CARD_FIELDS);
  for (const model of Object.values(manifest.models ?? {})) {
    for (const { name } of model.card ?? []) known.add(name);
  }
  const file = join(siteDir, brand.projectFolder, 'components', 'result-card.html');
  for (const [, key] of html.matchAll(BOUND_FIELD)) {
    // Inside a data-each the names belong to the item, so only the first segment of a path is checked.
    const field = key.split('.')[0];
    if (field === '' || known.has(field)) continue;
    const near = closest(field, [...known]);
    warn(`${file}: "${field}" is not a card field${near ? `. Did you mean ${near}?` : ''} Known fields: ${[...known].join(', ')}. This is fine if the site's cardData provides it.`);
  }
}
