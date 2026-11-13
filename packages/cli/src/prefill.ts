import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { brand } from '@starches/contracts';
import { indexGraph, parse, plan, type GraphJson, type GraphNode, type PlannedRule, type ResolvedField } from '@starches/templates';
import { Document, isScalar, visit, type Scalar } from 'yaml';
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

type Descriptors = Record<string, { nodegroup_id?: string; string_template?: string }>;

/** The node a model's `name` or `description` descriptor shows: its first `<Node Name>` within the descriptor's nodegroup. */
function descriptorNode(graph: GraphJson, kind: 'name' | 'description'): GraphNode | undefined {
  const functions: { config?: { descriptor_types?: Descriptors } }[] = (graph as Json).functions_x_graphs ?? [];
  for (const { config } of functions) {
    const descriptor = config?.descriptor_types?.[kind];
    const label = descriptor?.string_template?.match(/<([^>]+)>/)?.[1];
    if (!label) continue;
    const found = graph.nodes.find((node: Json) => node.alias && node.datatype === 'string' && node.nodegroup_id === descriptor?.nodegroup_id && node.name === label);
    if (found) return found;
  }
  return undefined;
}

function nameNode(graph: GraphJson): GraphNode | undefined {
  const isString = (node: GraphNode) => node.datatype === 'string' && Boolean(node.alias);
  const firstGroup = graph.nodegroups.find((group) => !group.parentnodegroup_id);
  const inFirstGroup = firstGroup && graph.nodes.find((node) => isString(node) && node.nodegroup_id === firstGroup.nodegroupid);
  return inFirstGroup ?? graph.nodes.find((node) => isString(node) && /name(_value)?$/.test(node.alias!));
}

const geometryNode = (graph: GraphJson) => graph.nodes.find((node) => node.datatype === GEOMETRY_DATATYPE && node.alias);

// The fields of each guessed graph entry that init is unsure of, to comment `# a guess`.
const guessedFields = new WeakMap<Json, string[]>();

/** A best guess at `graphs.<name>` for one graph: its name node for the search text and card, and its geometry. */
export function guessGraph(graph: GraphJson): Json | undefined {
  const described = descriptorNode(graph, 'name');
  const name = described ?? nameNode(graph);
  const geometry = geometryNode(graph);
  if (!name && !geometry) return undefined;
  const entry: Json = { fields: {} };
  const guessed: string[] = [];
  guessedFields.set(entry, guessed);
  if (name) {
    entry.fields.names = `${name.alias}, all`;
    if (!described) guessed.push('names');
  }
  if (geometry) {
    entry.fields.geometry = geometry.alias;
    entry.geometry = 'geometry';
    guessed.push('geometry');
  }
  if (name) {
    const description = descriptorNode(graph, 'description') ?? graph.nodes.find((node) => node.alias === 'description' && node.datatype === 'string');
    if (description) entry.fields.excerpt = `${description.alias}, the first`;
    const shown = () => (description ? ['names', 'excerpt'] : ['names']);
    entry.text = { index: shown() };
    entry.card = shown();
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

/** The ids a tile value links to: the `resourceId` of each related-resource entry, whether the node holds one or a list. */
function linkedIds(value: unknown): string[] {
  const entries = Array.isArray(value) ? value : [value];
  return entries.flatMap((entry) => (typeof entry?.resourceId === 'string' ? [entry.resourceId] : []));
}

/** One `sources` entry per business data file, the files holding records that other records link to, and the box around every geometry in them. */
function readBusinessData(siteDir: string, geometryIds: Set<string>): { sources: Json[]; referenceSources: string[]; box?: number[] } {
  const dir = join(siteDir, 'prebuild', 'business_data');
  const sources: Json[] = [];
  const idsByFile = new Map<string, string[]>();
  const linked = new Set<string>();
  let box: number[] | undefined;
  const extend = ([lon, lat]: number[]) => {
    box = box ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)] : [lon, lat, lon, lat];
  };
  if (!existsSync(dir)) return { sources, referenceSources: [] };
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
    const resources: Json[] = JSON.parse(readFileSync(join(dir, file), 'utf8')).business_data?.resources ?? [];
    const searchFor = new Set<string>();
    idsByFile.set(file, resources.map((resource) => resource.resourceinstance?.resourceinstanceid));
    for (const resource of resources) {
      if (resource.resourceinstance?.graph_id) searchFor.add(resource.resourceinstance.graph_id);
      for (const tile of resource.tiles ?? []) {
        for (const [nodeId, value] of Object.entries<any>(tile.data ?? {})) {
          for (const id of linkedIds(value)) linked.add(id);
          if (!geometryIds.has(nodeId)) continue;
          for (const feature of value?.features ?? []) eachPosition(feature.geometry?.coordinates, extend);
        }
      }
    }
    const slugPrefix = `${basename(file, '.json').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_`;
    sources.push({ resources: `prebuild/business_data/${file}`, slugPrefix, searchFor: [...searchFor] });
  }
  const referenceSources = [...idsByFile]
    .filter(([, ids]) => ids.some((id) => linked.has(id)))
    .map(([file]) => `prebuild/business_data/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  return { sources, referenceSources, box };
}

/** The site config init writes, filled from the graphs and business data in `prebuild/` and the page files. */
export function prefillSiteConfig(siteDir: string, graphs: SiteGraph[]): Json {
  const geometryIds = new Set(graphs.flatMap(({ graph }) => graph.nodes.filter((node) => node.datatype === GEOMETRY_DATATYPE).map((node) => node.nodeid)));
  const { sources, referenceSources, box } = readBusinessData(siteDir, geometryIds);
  const models: Json = {};
  const graphEntries: Json = {};
  for (const { id, file, graph } of graphs) {
    models[id] = { name: file, resources: [] };
    const entry = guessGraph(graph);
    if (entry) graphEntries[file] = entry;
  }
  return {
    map: { minSearchZoom: 6, presets: { home: homeFor(box) } },
    components: '*',
    models,
    graphs: graphEntries,
    sources,
    ...(referenceSources.length > 0 && { referenceSources }),
    permissions: sitePermissions(siteDir, graphs, graphEntries),
  };
}

// The keys init writes to prebuild.yaml rather than a file of their own.
const PREBUILD_KEYS = ['models', 'sources', 'referenceSources', 'customDatatypes'];

const KEY_COMMENTS: Record<string, string> = {
  map: ' Map settings; see documentation/docs/configuration.md. Most reach the page; presets never do.\n presets: named map views a page picks with `map: <name>` in its front matter. home frames the geometry in prebuild/business_data.',
  components: ` Every ${brand.name} component is included; list names instead to ship only those.`,
  prebuild: ' The data to build from, filled in by init from prebuild/. Never reaches a page.\n models: graph id to its model file in prebuild/graphs/resource_models/.\n sources: the business data, one entry per file.\n referenceSources: the files holding records that other records link to, loaded so linked records show their names.',
  graphs: ' How this graph is indexed. names comes from the model\'s name descriptor; a field marked "a guess" is not from the model, so check it.',
  permissions: ' Which nodegroups of each graph are public: the ones a page file or graphs entry uses. Anything left out stays private. Never reaches a page.',
};

// Files init writes with nothing set, so a person sees where the common settings go.
const EXAMPLES: Record<string, string> = {
  'search.yaml': '# Search settings, for example:\n# search:\n#   minSearchLength: 3\n',
  'theme.yaml': '# The built-in theme and the site\'s design token overrides, for example:\n# theme:\n#   name: default\n#   tokens:\n#     color:\n#       text:\n#         link: { $type: color, $value: "#aa0000" }\n',
};

function yamlText(contents: Json, comment: string | undefined, guesses: string[][] = []): string {
  const doc = new Document(contents);
  if (comment) doc.commentBefore = comment;
  visit(doc, {
    Seq(_key, seq) {
      if (seq.items.every((item) => isScalar(item))) seq.flow = true;
    },
  });
  for (const path of guesses) (doc.getIn(path, true) as Scalar).comment = ' a guess';
  return doc.toString({ flowCollectionPadding: false });
}

/** Writes `config` as the config folder: `<key>.yaml` for each top-level key, the build data keys in prebuild.yaml and each graph in graphs/<name>.yaml, each with a comment. The one place init writes site config. */
export function writeSiteConfig(folder: string, config: Json): void {
  mkdirSync(join(folder, 'graphs'), { recursive: true });
  const prebuild: Json = {};
  for (const [key, value] of Object.entries(config)) {
    if (PREBUILD_KEYS.includes(key)) {
      prebuild[key] = value;
    } else if (key === 'graphs') {
      for (const [name, entry] of Object.entries<Json>(value)) {
        const guesses = (guessedFields.get(entry) ?? []).map((field) => ['fields', field]);
        writeFileSync(join(folder, 'graphs', `${name}.yaml`), yamlText(entry, KEY_COMMENTS.graphs, guesses));
      }
    } else {
      writeFileSync(join(folder, `${key}.yaml`), yamlText({ [key]: value }, KEY_COMMENTS[key]));
    }
  }
  writeFileSync(join(folder, 'prebuild.yaml'), yamlText(prebuild, KEY_COMMENTS.prebuild));
  for (const [name, text] of Object.entries(EXAMPLES)) {
    if (!existsSync(join(folder, name))) writeFileSync(join(folder, name), text);
  }
}
