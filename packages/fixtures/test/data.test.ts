import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const data = join(import.meta.dirname, '..', 'data');

const readJson = (path: string) => JSON.parse(readFileSync(join(data, path), 'utf8'));
const jsonFiles = (dir: string): string[] =>
  readdirSync(join(data, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => join(e.parentPath, e.name));

const businessFiles = ['place-public', 'place-private', 'person'];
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
    expect(businessFiles.slice(0, 2).flatMap(resources)).toHaveLength(40);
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

  it('every source in prebuild.json points at a business data file', () => {
    const { sources } = readJson('prebuild/prebuild.json');
    expect(sources.map((s: any) => s.public)).toEqual([true, false, true]);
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
    const primaryId = conceptIdFor('Primary');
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

  it('both registers are used', () => {
    const registers = new Set(allResources.flatMap((r: any) => valuesOf(r, 'register').length ? valuesOf(r, 'register') : []));
    expect(registers.size).toBe(2);
  });
});

function conceptIdFor(label: string): string {
  for (const file of jsonFiles('prebuild/reference_data/collections')) {
    const collection = JSON.parse(readFileSync(file, 'utf8'));
    for (const [id, concept] of Object.entries<any>(collection.__allConcepts)) {
      if (concept.prefLabels.en.value === label) return id;
    }
  }
  throw new Error(`no concept ${label}`);
}
