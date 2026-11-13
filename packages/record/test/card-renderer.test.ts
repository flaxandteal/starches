import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/alizarin-loader.js', () => ({}));

import { buildCardTree } from '../src/card-renderer';

// Place (root) → names (ng-names: name_value, name_type) and location_data (ng-loc) → area_assignments → area_assignment (ng-area).
const node = (nodeid: string, alias: string, nodegroup_id: string | null) => ({ nodeid, alias, name: `${alias} name`, nodegroup_id });
const nodes = new Map([
  node('root', 'place', null),
  node('ng-names', 'names', 'ng-names'),
  node('n-value', 'name_value', 'ng-names'),
  node('n-type', 'name_type', 'ng-names'),
  node('ng-loc', 'location_data', 'ng-loc'),
  node('n-assignments', 'area_assignments', 'ng-loc'),
  node('ng-area', 'area_assignment', 'ng-area'),
  node('n-area-type', 'area_type', 'ng-area'),
].map((n) => [n.nodeid, n])) as any;
const edge = (domainnode_id: string, rangenode_id: string) => ({ domainnode_id, rangenode_id });
const nodegroups = new Map([
  ['ng-names', { nodegroupid: 'ng-names', cardinality: 'n', parentnodegroup_id: null }],
  ['ng-loc', { nodegroupid: 'ng-loc', cardinality: '1', parentnodegroup_id: null }],
  ['ng-area', { nodegroupid: 'ng-area', cardinality: 'n', parentnodegroup_id: 'ng-loc' }],
]) as any;
const graph = {
  cards: [
    { cardid: 'c-loc', name: 'Location', nodegroup_id: 'ng-loc', sortorder: 2 },
    { cardid: 'c-names', name: 'Names', description: 'What it is called', nodegroup_id: 'ng-names', sortorder: 1 },
    { cardid: 'c-area', name: 'Area', nodegroup_id: 'ng-area', sortorder: 0 },
    { cardid: 'c-off', name: 'Retired', nodegroup_id: 'ng-gone', active: false },
  ],
  cards_x_nodes_x_widgets: [
    { card_id: 'c-names', node_id: 'n-type', label: 'Type', sortorder: 2 },
    { card_id: 'c-names', node_id: 'n-value', label: 'Name', sortorder: 1, visible: false },
    { card_id: 'c-names', node_id: 'ng-names', sortorder: 0 },
    { card_id: 'c-area', node_id: 'n-area-type', label: 'Area type' },
    { card_id: 'c-area', node_id: 'missing' },
  ],
  edges: [
    edge('root', 'ng-names'), edge('ng-names', 'n-value'), edge('ng-names', 'n-type'),
    edge('root', 'ng-loc'), edge('ng-loc', 'n-assignments'), edge('n-assignments', 'ng-area'), edge('ng-area', 'n-area-type'),
  ],
} as any;

describe('buildCardTree', () => {
  const tree = buildCardTree(graph, nodes, nodegroups);

  it('nests cards by nodegroup, sorted, leaving out inactive cards', () => {
    expect(tree.map((card) => card.name)).toEqual(['Names', 'Location']);
    expect(tree[1].children.map((card) => card.name)).toEqual(['Area']);
    expect(tree[0]).toMatchObject({ nodegroupAlias: 'names', cardinality: 'n', description: 'What it is called', parentAccessPath: [] });
    expect(tree[1].cardinality).toBe('1');
  });

  it('lists each card\'s widgets in order, with the path to their node', () => {
    expect(tree[0].widgets.map((w) => [w.label, w.accessPath, w.isRootNode, w.visible])).toEqual([
      ['names name', [], true, true],
      ['Name', ['name_value'], false, false],
      ['Type', ['name_type'], false, true],
    ]);
    expect(tree[1].children[0].widgets.map((w) => w.nodeAlias)).toEqual(['area_type']);
  });

  it('reaches a child card through the semantic nodes between the two nodegroups', () => {
    expect(tree[1].children[0].parentAccessPath).toEqual(['area_assignments', 'area_assignment']);
  });

  it('builds nothing from a graph with no cards', () => {
    expect(buildCardTree({} as any, nodes, nodegroups)).toEqual([]);
  });
});
