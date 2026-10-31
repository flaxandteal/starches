import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { brand } from '@starches/contracts';
import { indexGraph, parse, plan, type GraphJson, type GraphNode, type PlannedRule, type ResolvedField } from '@starches/templates';
import { Document, isScalar, visit, type Scalar, type YAMLMap } from 'yaml';
import type { SiteGraph } from './init.js';

type Json = Record<string, any>;

const NEUTRAL_HOME = { center: [0, 20], zoom: 2 };
const GEOMETRY_DATATYPE = 'geojson-feature-collection';

/** The permissions key alizarin gives a graph: its slug, else its name, in PascalCase (`Model.wkrm.modelClassName`). */
export function modelClassName(graph: GraphJson & { slug?: string }): string {
  const base = graph.slug || indexGraph(graph).name;
  return base
    .replace(/[_-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

function nameNode(graph: GraphJson): GraphNode | undefined {
  const isString = (node: GraphNode) => node.datatype === 'string' && Boolean(node.alias);
  const firstGroup = graph.nodegroups.find((group) => !group.parentnodegroup_id);
  const inFirstGroup = firstGroup && graph.nodes.find((node) => isString(node) && node.nodegroup_id === firstGroup.nodegroupid);
  return inFirstGroup ?? graph.nodes.find((node) => isString(node) && /name(_value)?$/.test(node.alias!));
}

const geometryNode = (graph: GraphJson) => graph.nodes.find((node) => node.datatype === GEOMETRY_DATATYPE && node.alias);

/** A best guess at `graphs.<name>` for one graph: its name node for the search text and card, and its geometry. */
export function guessGraph(graph: GraphJson): Json | undefined {
  const name = nameNode(graph);
  const geometry = geometryNode(graph);
  if (!name && !geometry) return undefined;
  const entry: Json = { fields: {} };
  if (name) entry.fields.names = `${name.alias}, all`;
  if (geometry) {
    entry.fields.geometry = geometry.alias;
    entry.geometry = 'geometry';
  }
  if (name) {
    entry.text = { index: ['names'] };
    entry.card = ['names'];
  }
  return entry;
}

function ruleNodegroups(rule: PlannedRule | undefined, into: Set<string>): void {
  if (!rule) return;
  const add = (field: ResolvedField) => {
    into.add(field.nodegroup);
    for (const child of field.children ?? []) add(child);
  };
  add(rule.field);
  if (rule.whereField) add(rule.whereField);
  if (rule.labelField) add(rule.labelField);
  for (const part of rule.parts ?? []) if (typeof part !== 'string') add(part);
  for (const field of rule.tileFields ?? []) add(field);
}

/** The nodegroups a page file shows; a page that does not parse shows whatever of it resolves. */
export function pageNodegroups(source: string, graph: GraphJson): Set<string> {
  const used = new Set<string>();
  const { plan: planned } = plan(parse(source).page, graph);
  ruleNodegroups(planned.title, used);
  for (const section of planned.sections) {
    for (const block of section.blocks) {
      if (block.type !== 'group') continue;
      for (const item of block.items) if (item.type !== 'html') ruleNodegroups(item.rule, used);
    }
  }
  return used;
}

/** `permissions.<ModelClassName>`: the model root and every used nodegroup, with the parents a nested one is reached through. */
export function graphPermissions(graph: GraphJson, used: Set<string>): Record<string, true> {
  const parentOf = new Map(graph.nodegroups.map((group) => [group.nodegroupid, group.parentnodegroup_id]));
  const ids = new Set<string>();
  for (const id of used) {
    for (let current: string | null | undefined = id; current && !ids.has(current); current = parentOf.get(current)) ids.add(current);
  }
  const permissions: Record<string, true> = { '': true };
  for (const group of graph.nodegroups) {
    if (!ids.has(group.nodegroupid)) continue;
    const top = graph.nodes.find((node) => node.nodeid === group.nodegroupid);
    if (top?.alias) permissions[top.alias] = true;
  }
  return permissions;
}

function fieldNodegroups(graph: GraphJson, entry: Json | undefined): Set<string> {
  const used = new Set<string>();
  for (const rule of Object.values<string>(entry?.fields ?? {})) {
    const alias = rule.split(',')[0].trim();
    const node = graph.nodes.find((candidate) => candidate.alias === alias);
    if (node?.nodegroup_id) used.add(node.nodegroup_id);
  }
  return used;
}

/** The permissions for every graph, from its page file under the project folder and its `graphs` entry. */
export function sitePermissions(siteDir: string, graphs: SiteGraph[], graphEntries: Json): Json {
  const permissions: Json = {};
  for (const { slug, file, graph } of graphs) {
    const used = fieldNodegroups(graph, graphEntries[file]);
    const page = join(siteDir, brand.projectFolder, 'pages', `${slug}.md`);
    if (existsSync(page)) for (const id of pageNodegroups(readFileSync(page, 'utf8'), graph)) used.add(id);
    permissions[modelClassName(graph)] = graphPermissions(graph, used);
  }
  return permissions;
}

function eachPosition(coordinates: unknown, visitPosition: (position: number[]) => void): void {
  if (!Array.isArray(coordinates)) return;
  if (typeof coordinates[0] === 'number') visitPosition(coordinates);
  else for (const child of coordinates) eachPosition(child, visitPosition);
}

/** A map centre and zoom that frame `[west, south, east, north]`; one zoom out from a tight fit, for the viewport's shape. */
export function homeFor(box: number[] | undefined): { center: number[]; zoom: number } {
  if (!box) return NEUTRAL_HOME;
  const [west, south, east, north] = box;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const span = Math.max(east - west, north - south);
  const zoom = span === 0 ? 14 : Math.max(0, Math.min(14, Math.floor(Math.log2(360 / span)) - 1));
  return { center: [round((west + east) / 2), round((south + north) / 2)], zoom };
}

/** One `sources` entry per business data file, and the box around every geometry in them. */
function readBusinessData(siteDir: string, geometryIds: Set<string>): { sources: Json[]; box?: number[] } {
  const dir = join(siteDir, 'prebuild', 'business_data');
  const sources: Json[] = [];
  let box: number[] | undefined;
  const extend = ([lon, lat]: number[]) => {
    box = box ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)] : [lon, lat, lon, lat];
  };
  if (!existsSync(dir)) return { sources };
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const resources: Json[] = JSON.parse(readFileSync(join(dir, file), 'utf8')).business_data?.resources ?? [];
    const searchFor = new Set<string>();
    for (const resource of resources) {
      if (resource.resourceinstance?.graph_id) searchFor.add(resource.resourceinstance.graph_id);
      for (const tile of resource.tiles ?? []) {
        for (const [nodeId, value] of Object.entries<any>(tile.data ?? {})) {
          if (!geometryIds.has(nodeId)) continue;
          for (const feature of value?.features ?? []) eachPosition(feature.geometry?.coordinates, extend);
        }
      }
    }
    const slugPrefix = `${basename(file, '.json').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_`;
    sources.push({ resources: `prebuild/business_data/${file}`, slugPrefix, searchFor: [...searchFor] });
  }
  return { sources, box };
}

/** The site config init writes, filled from the graphs and business data in `prebuild/` and the page files. */
export function prefillSiteConfig(siteDir: string, graphs: SiteGraph[]): Json {
  const geometryIds = new Set(graphs.flatMap(({ graph }) => graph.nodes.filter((node) => node.datatype === GEOMETRY_DATATYPE).map((node) => node.nodeid)));
  const { sources, box } = readBusinessData(siteDir, geometryIds);
  const models: Json = {};
  const graphEntries: Json = {};
  for (const { id, file, graph } of graphs) {
    models[id] = { name: file, resources: [] };
    const entry = guessGraph(graph);
    if (entry) graphEntries[file] = entry;
  }
  return {
    minSearchZoom: 10,
    components: [],
    presets: { map: { home: homeFor(box) } },
    models,
    graphs: graphEntries,
    sources,
    permissions: sitePermissions(siteDir, graphs, graphEntries),
  };
}

const HEADER = ` All of this site's config, filled in by init from prebuild/. Runtime keys (map, search, asset, theme, components and so on)
 reach the page; the build keys (models, sources, graphs, indexes, permissions, pages) never do.
 Schema: packages/contracts/schemas/site.schema.json. Guide: documentation/docs/configuration.md.`;

const KEY_COMMENTS: Record<string, string> = {
  minSearchZoom: ' Runtime settings, for example map: { basemaps: [openfreemap-liberty] } or theme: { name: default }.',
  components: ' Components to ship; an empty list ships them all.',
  presets: ' Named map settings a page picks with `map: <name>` in its front matter. home frames the geometry in prebuild/business_data.',
  models: ' Graph id to its model file in prebuild/graphs/resource_models/.',
  graphs: ' How each graph is indexed. Each entry is a guess: names is a string node, geometry the first geometry node. Check them.',
  sources: ' The business data to build from, one entry per file.',
  permissions: ' Which nodegroups of each graph are public: the ones a page file or graphs entry uses. Anything left out stays private.',
};

/** Writes `config` as the site config file, with a comment on each top-level key. The one place init writes site config. */
export function writeSiteConfig(path: string, config: Json): void {
  const doc = new Document(config);
  doc.commentBefore = HEADER;
  for (const pair of (doc.contents as YAMLMap<Scalar<string>, unknown>).items) {
    const comment = KEY_COMMENTS[pair.key.value];
    if (comment) pair.key.commentBefore = comment;
  }
  visit(doc, {
    Seq(_key, seq) {
      if (seq.items.every((item) => isScalar(item))) seq.flow = true;
    },
  });
  for (const [name, entry] of Object.entries<Json>(config.graphs ?? {})) {
    for (const key of Object.keys(entry.fields ?? {})) {
      const value = doc.getIn(['graphs', name, 'fields', key], true) as Scalar;
      value.comment = ' a guess';
    }
  }
  writeFileSync(path, doc.toString({ flowCollectionPadding: false }));
}
