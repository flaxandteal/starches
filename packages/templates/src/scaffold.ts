import { indexGraph, type GraphJson, type GraphNode } from './graph-index.js';

type Localised = string | Record<string, string>;

export interface ScaffoldNode extends GraphNode {
  name: Localised;
}

export interface ScaffoldCard {
  name: Localised;
  nodegroup_id: string;
  sortorder: number | null;
}

export interface ScaffoldGraph extends GraphJson {
  nodes: ScaffoldNode[];
  cards: ScaffoldCard[];
}

const text = (name: Localised) => (typeof name === 'string' ? name : (name.en ?? Object.values(name)[0] ?? ''));

// A colon in a label would be read as the start of the field rule.
const label = (name: Localised) => text(name).replace(/:/g, '');

/** Writes a starter page template: one `###` group per nodegroup, in card order, with every data node as a field line, and the record map on when the graph has geometry. */
export function scaffold(input: ScaffoldGraph | { graph: ScaffoldGraph[] }): string {
  const graph = 'graph' in input ? input.graph[0] : input;
  const position = new Map(graph.nodes.map((node, index) => [node.nodeid, index]));
  const lines = ['---', `model: ${indexGraph(graph).name}`];
  if (graph.nodes.some((node) => node.datatype === 'geojson-feature-collection')) lines.push('map: true');
  lines.push('---', '', '## Overview');

  const sortorder = (id: string) => graph.cards.find((card) => card.nodegroup_id === id)?.sortorder ?? 0;
  const compare = (a: string, b: string) =>
    sortorder(a) - sortorder(b) || (position.get(a) ?? 0) - (position.get(b) ?? 0);

  function write(parent: string | null) {
    const ids = graph.nodegroups
      .filter((group) => (group.parentnodegroup_id ?? null) === parent)
      .map((group) => group.nodegroupid)
      .sort(compare);
    for (const id of ids) {
      const card = graph.cards.find((c) => c.nodegroup_id === id);
      const topNode = graph.nodes.find((node) => node.nodeid === id);
      lines.push('', `### ${card ? text(card.name) : text(topNode?.name ?? id)}`);
      for (const node of graph.nodes) {
        if (node.nodegroup_id === id && node.alias && node.datatype !== 'semantic') {
          lines.push(`- ${label(node.name)}: ${node.alias}`);
        }
      }
      write(id);
    }
  }
  write(null);
  return `${lines.join('\n')}\n`;
}

/** Writes a starter search file: every string node searchable, and an empty card. */
export function scaffoldSearch(input: ScaffoldGraph | { graph: ScaffoldGraph[] }): string {
  const graph = 'graph' in input ? input.graph[0] : input;
  const lines = ['## Searchable', ''];
  for (const node of graph.nodes) {
    if (node.alias && node.datatype === 'string') lines.push(`- ${node.alias}`);
  }
  lines.push('', '## Card', '');
  return `${lines.join('\n')}\n`;
}
