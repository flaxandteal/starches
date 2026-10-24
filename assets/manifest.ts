import type { BuildManifest as Manifest } from '@starches/contracts';
import type { Plan } from '@starches/templates';
import { brand } from './generated/brand';

type PathValues = Record<string, string>;
type Outputs = Record<string, Record<string, string> | undefined>;

const SUPPORTED_MAJOR = 1;

function showVersionError(version: unknown): void {
  const message = `Unsupported ${brand.manifestFile} formatVersion ${String(version)}; this site supports version ${SUPPORTED_MAJOR}.`;
  console.error(message);
  const alert = document.createElement('div');
  alert.setAttribute('role', 'alert');
  alert.textContent = message;
  (document.querySelector('main') ?? document.body).prepend(alert);
}

async function fetchManifest(): Promise<Manifest | null> {
  try {
    const response = await fetch(`/${brand.manifestFile}`);
    if (!response.ok) return null;
    const manifest = await response.json();
    if (Math.floor(Number(manifest?.formatVersion)) !== SUPPORTED_MAJOR) {
      showVersionError(manifest?.formatVersion);
      return null;
    }
    return manifest;
  } catch {
    return null;
  }
}

// Started when this module is evaluated, so the request runs alongside page setup; every bundle on the page shares it.
const manifestKey = Symbol.for(`${brand.slug}:manifest`);
const shared = globalThis as unknown as Record<symbol, Promise<Manifest | null> | undefined>;
const manifestPromise = (shared[manifestKey] ??= fetchManifest());

export function loadManifest(): Promise<Manifest | null> {
  return manifestPromise;
}

function fill(path: string, values: PathValues = {}): string {
  return path.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
}

// Manifest path for an output ("spatial") or one of its extra fields ("spatial.ids"), relative to the build root.
function outputPath(manifest: Manifest | null, key: string): string | undefined {
  const [name, field = 'path'] = key.split('.');
  return (manifest?.outputs as Outputs | undefined)?.[name]?.[field];
}

/** Absolute URL of a manifest output, or `fallback` when the manifest does not name it. */
export function outputUrl(manifest: Manifest | null, key: string, fallback: string, values?: PathValues): string {
  const path = outputPath(manifest, key);
  return path ? `/${fill(path, values)}` : fallback;
}

/** Filter pill labels by filter name; none when a manifest-described build wrote no labels file. */
export async function loadFilterLabels(manifest: Manifest | null): Promise<Record<string, Record<string, string>>> {
  if (manifest && !outputPath(manifest, 'filterLabels')) return {};
  try {
    const response = await fetch(outputUrl(manifest, 'filterLabels', '/pagefind/filter-labels.json'));
    return response.ok ? await response.json() : {};
  } catch {
    return {};
  }
}

/** Path config shared by every page's `ArchesClientRemoteStatic`; the record index is for pages that list a model's records. */
export function definitionsClient(manifest: Manifest | null, options: { recordIndex?: boolean } = {}) {
  const relative = (key: string, fallback: string, values?: PathValues) =>
    fill(outputPath(manifest, key) ?? fallback, values);
  const config = {
    allGraphFile: () => relative('graphs.index', 'definitions/graphs/_all.json'),
    graphToGraphFile: (graph: { name: { toString(): string } }) =>
      relative('graphs', 'definitions/graphs/resource_models/{name}.json', { name: graph.name.toString() }),
    resourceIdToFile: (resourceId: string) =>
      relative('records', 'definitions/business_data/{slug}.json', { slug: resourceId }),
    collectionIdToFile: (collectionId: string) =>
      relative('reference', 'definitions/reference_data/collections/{id}.json', { id: collectionId }),
  };
  if (!options.recordIndex) return config;
  return {
    ...config,
    graphIdToResourcesFiles: (graphId: { toString(): string }) => [recordIndexPath(manifest, graphId.toString())],
  };
}

/** Relative path of a model's record list. */
export function recordIndexPath(manifest: Manifest | null, graphId: string): string {
  return fill(outputPath(manifest, 'recordIndex') ?? 'definitions/business_data/_{graphid}.json', { graphid: graphId });
}

export function templateForGraph(manifest: Manifest | null, graphId: string, fallback?: string): string | undefined {
  return manifest?.models?.[graphId]?.template ?? fallback;
}

export function hasSlugPrefixes(manifest: Manifest | null): boolean {
  return Object.values(manifest?.models ?? {}).some((model) => model.slugPrefixes?.length);
}

export function graphIdForSlug(manifest: Manifest | null, slug: string): string | null {
  for (const [graphId, model] of Object.entries(manifest?.models ?? {})) {
    if (model.slugPrefixes?.some((prefix) => slug.startsWith(prefix))) return graphId;
  }
  return null;
}

/** A model's compiled page plan; null when the build wrote none or it cannot be read. */
export async function loadPagePlan(manifest: Manifest | null, graphId: string): Promise<Plan | null> {
  if (!manifest?.models?.[graphId]?.pagePlan) return null;
  try {
    const response = await fetch(outputUrl(manifest, 'pagePlans', `/page-plans/${graphId}.json`, { graphid: graphId }));
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
