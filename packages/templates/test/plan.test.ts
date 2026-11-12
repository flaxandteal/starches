import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { brand } from '@starches/contracts';
import { describe, expect, it } from 'vitest';
import { parse, plan, type GraphJson, type PlannedGroup, type PlannedRule } from '../src/index.js';

const require = createRequire(import.meta.url);

const fixtures = path.dirname(require.resolve(`${brand.npmScope}/fixtures/package.json`));
const placeFile = JSON.parse(readFileSync(path.join(fixtures, 'data/prebuild/graphs/resource_models/Place.json'), 'utf8'));

const run = (body: string, graph = placeFile) => {
  const { page, errors: parseErrors } = parse(`---\nmodel: Place\n---\n## S\n### G\n${body}\n`);
  expect(parseErrors).toEqual([]);
  return plan(page, graph);
};

const firstRule = (result: ReturnType<typeof run>): PlannedRule => {
  const group = result.plan.sections[0].blocks[0] as PlannedGroup;
  return (group.items[0] as { rule: PlannedRule }).rule;
};

describe('plan', () => {
  it('single field has no loop', () => {
    const result = run('register');
    expect(result.errors).toEqual([]);
    const { field } = firstRule(result);
    expect(field.chain).toEqual([{ alias: 'register', loop: false }]);
    expect(field.path).toBe('register');
    expect(field.flatten).toBe(false);
  });

  it('cardinality-n field loops at its nodegroup', () => {
    const { field } = firstRule(run('street'));
    expect(field.chain).toEqual([
      { alias: 'addresses', loop: true },
      { alias: 'street', loop: false },
    ]);
    expect(field.path).toBe('addresses.street');
  });

  it('nested n with a concept list loops twice and flattens', () => {
    const { field } = firstRule(run('classification_types'));
    expect(field.chain).toEqual([
      { alias: 'classifications', loop: true },
      { alias: 'classification_details', loop: true },
      { alias: 'classification_types', loop: false },
    ]);
    expect(field.flatten).toBe(true);
  });

  it('a nodegroup lists its child fields; a plain field has none', () => {
    const { field } = firstRule(run('addresses'));
    expect(field.children?.map((child) => child.path)).toEqual([
      'addresses.street',
      'addresses.suburb',
      'addresses.postcode',
      'addresses.county',
    ]);
    expect(firstRule(run('street')).field.children).toBeUndefined();
  });

  it('resource list flattens', () => {
    const { field } = firstRule(run('related_person'));
    expect(field.flatten).toBe(true);
    expect(field.chain).toEqual([{ alias: 'related_person', loop: false }]);
  });

  it('group under one n ancestor repeats per tile', () => {
    const result = run('street\nsuburb\npostcode\ncounty');
    const group = result.plan.sections[0].blocks[0] as PlannedGroup;
    expect(group.items).toHaveLength(4);
    expect(group.repeatsOn).toBe('addresses');
    expect(result.warnings).toEqual([]);
  });

  it('group across unrelated branches warns', () => {
    const result = run('name_value\nstreet');
    const group = result.plan.sections[0].blocks[0] as PlannedGroup;
    expect(group.repeatsOn).toBeUndefined();
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].line).toBe(5);
    expect(result.warnings[0].message).toContain('(line 5)');
    expect(result.warnings[0].message).toContain('name_value (in names)');
    expect(result.warnings[0].message).toContain('street (in addresses)');
  });

  it('where on a sibling in the same tile is accepted', () => {
    const result = run('name_value, where name_use_type is Primary');
    expect(result.errors).toEqual([]);
    const rule = firstRule(result);
    expect(rule.whereField?.alias).toBe('name_use_type');
    expect(rule.where?.value).toBe('Primary');
  });

  it('where on a field in another nodegroup is an error', () => {
    const result = run('name_value, where street is Main');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].line).toBe(6);
    expect(result.errors[0].message).toContain('"where street"');
    expect(result.errors[0].message).toContain('"name_value"');
  });

  it('a joined value resolves each placeholder between its literal text', () => {
    const result = run('"{street}, {suburb} {postcode}"');
    expect(result.errors).toEqual([]);
    const rule = firstRule(result);
    expect(rule.field.path).toBe('addresses.street');
    expect(rule.parts?.map((part) => (typeof part === 'string' ? part : part.path))).toEqual([
      'addresses.street',
      ', ',
      'addresses.suburb',
      ' ',
      'addresses.postcode',
    ]);
  });

  it('a joined value across nodegroups is an error', () => {
    const result = run('"{street} ({name_value})"');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain('"{name_value}" must be in the same tile as "street"');
  });

  it('label from resolves a field of the same tile, and not one elsewhere', () => {
    const rule = firstRule(run('name_value, label from name_use_type'));
    expect(rule.labelField?.path).toBe('names.name_use_type');
    const result = run('name_value, label from street');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain('"label from street" must be in the same tile as "name_value"');
  });

  it('a site handler carries its tile fields and warns once per name', () => {
    const result = run('street, as tidy\nsuburb, as tidy\npostcode, as coordinates\ncounty, as shout');
    expect(result.errors).toEqual([]);
    expect(firstRule(result).tileFields?.map((field) => field.alias)).toEqual(['street', 'suburb', 'postcode', 'county']);
    const items = (result.plan.sections[0].blocks[0] as PlannedGroup).items as { rule: PlannedRule }[];
    expect(items[2].rule.tileFields).toBeUndefined();
    expect(result.warnings.map((warning) => [warning.line, warning.message.split(' (')[0]])).toEqual([
      [6, '"as tidy"'],
      [9, '"as shout"'],
    ]);
    expect(result.warnings[0].message).toContain('format:tidy');
  });

  it('unknown alias suggests the closest', () => {
    const result = run('name_valeu');
    expect(result.errors).toEqual([
      { line: 6, message: 'Unknown field "name_valeu" (line 6). Did you mean name_value?' },
    ]);
  });

  it('dotted path is checked step by step', () => {
    expect(run('addresses.street').errors).toEqual([]);
    const result = run('names.street');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].message).toContain('Field "street" is not under "names"');
  });

  it('duplicate alias: last wins with a warning', () => {
    const graph = structuredClone(placeFile);
    const nodes: { alias: string; nodeid: string }[] = graph.graph[0].nodes;
    const street = nodes.find((node) => node.alias === 'street')!;
    const suburb = nodes.find((node) => node.alias === 'suburb')!;
    suburb.alias = 'street';
    const result = run('street', graph);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].message).toContain(`"street"`);
    expect(result.warnings[0].message).toContain(street.nodeid);
    expect(result.warnings[0].message).toContain(suburb.nodeid);
    expect(result.errors).toEqual([]);
    expect(firstRule(result).field.alias).toBe('street');
  });

  it('dotted path picks the shadowed duplicate under its own parent', () => {
    const graph = structuredClone(placeFile);
    const nodes: { alias: string; nodeid: string }[] = graph.graph[0].nodes;
    nodes.find((node) => node.alias === 'description')!.alias = 'street';
    const result = run('addresses.street', graph);
    expect(result.errors).toEqual([]);
    expect(firstRule(result).field.path).toBe('addresses.street');
  });

  it('model mismatch is an error', () => {
    const { page } = parse('---\nmodel: Person\n---\n## S\n### G\nregister\n');
    const result = plan(page, placeFile);
    expect(result.errors).toEqual([
      { line: 1, message: 'The page is for model "Person" but the graph is "Place"' },
    ]);
  });

  it('carries the record map switch only when the template turns it on', () => {
    const on = plan(parse('---\nmodel: Place\nmap: true\n---\n## S\n### G\nregister\n').page, placeFile);
    expect(on.plan.map).toBe(true);
    expect(run('register').plan).not.toHaveProperty('map');
  });

  it('plan is plain JSON', () => {
    const result = run('street\nname_value, where name_use_type is Primary, else the first');
    expect(JSON.parse(JSON.stringify(result.plan))).toEqual(result.plan);
  });

  it('accepts a bare graph object as well as the file wrapper', () => {
    expect(run('register', placeFile.graph[0]).errors).toEqual([]);
  });
});
