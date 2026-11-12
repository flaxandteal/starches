import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VIEW } from '../model/resources.mjs';

const data = join(import.meta.dirname, '..', 'data');

const readJson = (path: string) => JSON.parse(readFileSync(join(data, path), 'utf8'));
const jsonFiles = (dir: string): string[] =>
  readdirSync(join(data, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => join(e.parentPath, e.name));

const businessFiles = ['place-public', 'place-private', 'place-missing-id', 'person', 'person-private'];
const resources = (name: string) => readJson(`prebuild/business_data/${name}.json`).business_data.resources;
const allResources = businessFiles.flatMap(resources);
const cases: Record<string, { key: string; resourceinstanceid: string | null }[]> = readJson('cases.json');
const graphs = readJson('prebuild/graphs.json').models;
const placeGraph = readJson('prebuild/graphs/resource_models/Place.json').graph[0];

const nodeId = (alias: string): string => placeGraph.nodes.find((n: any) => n.alias === alias).nodeid;
const byId = (id: string) => allResources.find((r: any) => r.resourceinstance.resourceinstanceid === id);
const tilesOf = (resource: any, alias: string) => resource.tiles.filter((t: any) => nodeId(alias) in t.data);
const valuesOf = (resource: any, alias: string) => tilesOf(resource, alias).map((t: any) => t.data[nodeId(alias)]);

describe('fixture files', () => {
  it('every JSON file parses', () => {
    const files = jsonFiles('prebuild');
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) expect(() => JSON.parse(readFileSync(file, 'utf8'))).not.toThrow();
  });

  it('has 40 places and 10 people', () => {
    expect(businessFiles.slice(0, 3).flatMap(resources)).toHaveLength(40);
    expect(resources('person')).toHaveLength(10);
  });

  it('resourceinstanceids are unique, except the one deliberately missing', () => {
    const ids = allResources.map((r: any) => r.resourceinstance.resourceinstanceid);
    const present = ids.filter((id: unknown) => id !== undefined);
    expect(ids.length - present.length).toBe(1);
    expect(new Set(present).size).toBe(present.length);
  });

  it('every resource belongs to a graph listed in graphs.json', () => {
    for (const r of allResources) expect(graphs[r.resourceinstance.graph_id]).toBeDefined();
  });

  it('graphs.json names have no .json and each names a model file', () => {
    const entries = Object.entries<any>(graphs);
    expect(entries.length).toBe(3);
    for (const [id, { name }] of entries) {
      expect(name).not.toMatch(/\.json$/);
      expect(readJson(`prebuild/graphs/resource_models/${name}.json`).graph[0].graphid).toBe(id);
    }
  });

  it('a Registry model exists', () => {
    const registry = readJson('prebuild/graphs/resource_models/Registry.json').graph[0];
    expect(registry.nodes.map((n: any) => n.alias)).toContain('registry_name');
    expect(Object.values<any>(graphs).map((g) => g.name)).toContain('Registry');
  });

  it("public sources' resources carry __scopes public, private ones do not", () => {
    const { sources } = readJson('prebuild/prebuild.json');
    for (const s of sources) {
      const list = readJson(s.resources).business_data.resources;
      expect(list.length).toBeGreaterThan(0);
      for (const r of list) expect(r.__scopes).toEqual(s.resources.includes('private') ? undefined : ['public']);
    }
  });

  it('place-public.json has no resource without an id; place-missing-id.json has exactly place-13', () => {
    const idOf = (r: any) => r.resourceinstance.resourceinstanceid;
    expect(resources('place-public').length).toBeGreaterThan(0);
    expect(resources('place-public').every((r: any) => idOf(r))).toBe(true);
    const missing = resources('place-missing-id');
    expect(missing.map((r: any) => r.resourceinstance.legacyid)).toEqual(['place-13']);
    expect(idOf(missing[0])).toBeUndefined();
  });

  it('permissions.json allows the expected nodegroups', () => {
    const permissions = readJson('prebuild/permissions.json');
    const groups = placeGraph.nodes.filter((n: any) => n.nodegroup_id === n.nodeid && n.alias);
    expect(Object.keys(permissions.Place).sort()).toEqual(['', ...groups.map((n: any) => n.alias)].sort());
    expect(permissions.Place.descriptions).toEqual({
      path: `.data.${nodeId('description_type')}`,
      allowed: [valueIdFor('Summary')],
    });
    expect(permissions.Person).toBe(true);
  });

  it('concept tile values are value ids', () => {
    const valueIds = new Set(collectionConcepts().map((c) => c.prefLabels.en.id));
    const conceptIds = new Set(collectionConcepts().map((c) => c.id));
    const conceptNodes = new Set(
      placeGraph.nodes.filter((n: any) => n.datatype === 'concept' || n.datatype === 'concept-list').map((n: any) => n.nodeid),
    );
    let checked = 0;
    for (const r of businessFiles.slice(0, 3).flatMap(resources)) {
      for (const tile of r.tiles) {
        for (const node of conceptNodes) {
          if (!(node in tile.data)) continue;
          for (const value of [tile.data[node]].flat()) {
            expect(valueIds.has(value), value).toBe(true);
            expect(conceptIds.has(value), value).toBe(false);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('descriptions permission allows the Summary value id', () => {
    const { allowed } = readJson('prebuild/permissions.json').Place.descriptions;
    expect(allowed).toEqual([valueIdFor('Summary')]);
    const summaries = allResources.flatMap((r: any) => valuesOf(r, 'description_type')).filter((v: any) => allowed.includes(v));
    expect(summaries.length).toBeGreaterThan(0);
  });

  it('every source in prebuild.json points at a business data file', () => {
    const { sources } = readJson('prebuild/prebuild.json');
    expect(sources.map((s: any) => s.resources)).toEqual(['place-public', 'place-private', 'person', 'person-private'].map((n) => `prebuild/business_data/${n}.json`));
    for (const s of sources) expect(() => readFileSync(join(data, s.resources))).not.toThrow();
  });
});

describe('cases', () => {
  it('every case lists at least one resource, and each id resolves', () => {
    expect(Object.keys(cases).length).toBeGreaterThan(10);
    for (const [name, list] of Object.entries(cases)) {
      expect(list.length, name).toBeGreaterThan(0);
      for (const { key, resourceinstanceid } of list) {
        if (name === 'no-resourceinstanceid') expect(resourceinstanceid).toBeNull();
        else expect(byId(resourceinstanceid!), key).toBeDefined();
      }
    }
  });

  it('data/README.md names every case and its ids', () => {
    const readme = readFileSync(join(data, 'README.md'), 'utf8');
    for (const [name, list] of Object.entries(cases)) {
      expect(readme).toContain(`\`${name}\``);
      for (const { key } of list) expect(readme).toContain(`\`${key}\``);
    }
  });

  const forCase = (name: string) => cases[name].map((c) => byId(c.resourceinstanceid!));

  it('multi-name cases have several names, with and without a Primary', () => {
    const primaryId = valueIdFor('Primary');
    const hasPrimary = (r: any) => valuesOf(r, 'name_use_type').includes(primaryId);
    for (const r of forCase('multi-name-with-primary')) {
      expect(tilesOf(r, 'name_value').length).toBeGreaterThan(1);
      expect(hasPrimary(r)).toBe(true);
    }
    for (const r of forCase('multi-name-no-primary')) {
      expect(tilesOf(r, 'name_value').length).toBeGreaterThan(1);
      expect(hasPrimary(r)).toBe(false);
    }
  });

  it('multi-geometry has three geometry tiles, no-geometry has none', () => {
    for (const r of forCase('multi-geometry')) {
      const types = valuesOf(r, 'geometry_feature').map((v: any) => v.features[0].geometry.type);
      expect(types).toEqual(['Point', 'Polygon', 'LineString']);
    }
    for (const r of forCase('no-geometry')) expect(tilesOf(r, 'geometry_feature')).toHaveLength(0);
  });

  it('nested classification tiles have child tiles with a concept list', () => {
    for (const r of forCase('nested-classification-concept-list')) {
      const parents = tilesOf(r, 'classification_label');
      const children = tilesOf(r, 'classification_types');
      expect(parents.length).toBeGreaterThan(1);
      expect(children.length).toBe(parents.length);
      for (const child of children) {
        expect(parents.map((p: any) => p.tileid)).toContain(child.parenttile_id);
        expect(Array.isArray(child.data[nodeId('classification_types')])).toBe(true);
      }
    }
  });

  it('multi-address has two address tiles', () => {
    for (const r of forCase('multi-address')) expect(tilesOf(r, 'street')).toHaveLength(2);
  });

  it('long-description is over 2,000 characters', () => {
    for (const r of forCase('long-description')) {
      const [description] = valuesOf(r, 'description');
      expect(description.en.value.length).toBeGreaterThan(2000);
    }
  });

  it('private places are only in the private file', () => {
    const privateIds = resources('place-private').map((r: any) => r.resourceinstance.resourceinstanceid);
    expect(privateIds.sort()).toEqual(cases.private.map((c) => c.resourceinstanceid).sort());
  });

  it('related places point at an existing person', () => {
    const personIds = resources('person').map((r: any) => r.resourceinstance.resourceinstanceid);
    for (const r of forCase('related-resource')) {
      const [links] = valuesOf(r, 'related_person');
      expect(personIds).toContain(links[0].resourceId);
    }
  });

  it('a public place points at the private person, who is only in person-private.json', () => {
    const [privatePerson] = resources('person-private');
    expect(privatePerson.__scopes).toBeUndefined();
    expect(cases['private-person'].map((c) => c.resourceinstanceid)).toEqual([privatePerson.resourceinstance.resourceinstanceid]);
    const [place] = forCase('links-to-private');
    expect(place.__scopes).toEqual(['public']);
    const [links] = valuesOf(place, 'related_person');
    expect(links[0].resourceId).toBe(privatePerson.resourceinstance.resourceinstanceid);
  });

  it('both registers are used', () => {
    const registers = new Set(allResources.flatMap((r: any) => valuesOf(r, 'register').length ? valuesOf(r, 'register') : []));
    expect(registers.size).toBe(2);
  });
});

function collectionConcepts(): any[] {
  return jsonFiles('prebuild/reference_data/collections').flatMap((file) =>
    Object.values<any>(JSON.parse(readFileSync(file, 'utf8')).__allConcepts),
  );
}

function valueIdFor(label: string): string {
  for (const concept of collectionConcepts()) {
    if (concept.prefLabels.en.value === label) return concept.prefLabels.en.id;
  }
  throw new Error(`no concept ${label}`);
}

describe('map view', () => {
  // A phone-sized viewport is the smallest the view has to frame.
  const [width, height] = [360, 640];
  const lonSpan = (360 / (512 * 2 ** VIEW.zoom)) * width;
  const latSpan = lonSpan * (height / width) * Math.cos((VIEW.center[1] * Math.PI) / 180);

  const coordinates = (geometry: any): number[][] =>
    geometry.type === 'Point' ? [geometry.coordinates]
      : geometry.type === 'LineString' ? geometry.coordinates
        : geometry.coordinates.flat();

  it('frames every fixture coordinate', () => {
    const points = allResources.flatMap((r: any) =>
      valuesOf(r, 'geometry_feature').flatMap((v: any) => v.features.flatMap((f: any) => coordinates(f.geometry))));
    expect(points.length).toBeGreaterThan(40);
    for (const [lon, lat] of points) {
      expect(Math.abs(lon - VIEW.center[0])).toBeLessThan(lonSpan / 2);
      expect(Math.abs(lat - VIEW.center[1])).toBeLessThan(latSpan / 2);
    }
  });
});
