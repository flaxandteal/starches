export interface GraphNode {
  nodeid: string;
  alias: string | null;
  datatype: string;
  nodegroup_id: string | null;
  istopnode?: boolean;
}

export interface GraphJson {
  name: string | Record<string, string>;
  nodes: GraphNode[];
  edges: { domainnode_id: string; rangenode_id: string }[];
  nodegroups: { nodegroupid: string; cardinality: string | null; parentnodegroup_id: string | null }[];
}

export interface GraphWarning {
  line?: number;
  message: string;
}

export interface GraphIndex {
  name: string;
  root: GraphNode | undefined;
  aliases: Map<string, GraphNode>;
  nodes: Map<string, GraphNode>;
  /** nodeid to the nodeid of its parent. */
  parents: Map<string, string>;
  /** nodegroupid to its cardinality. */
  cardinalities: Map<string, string | null>;
  warnings: GraphWarning[];
}

/** Indexes a graph by alias, parent and nodegroup. Empty aliases are skipped and the last duplicate wins, as in Alizarin. */
export function indexGraph(input: GraphJson | { graph: GraphJson[] }): GraphIndex {
  const graph = 'graph' in input ? input.graph[0] : input;
  const aliases = new Map<string, GraphNode>();
  const warnings: GraphWarning[] = [];
  for (const node of graph.nodes) {
    if (!node.alias) continue;
    const earlier = aliases.get(node.alias);
    if (earlier) {
      warnings.push({
        message: `Alias "${node.alias}" is used by nodes ${earlier.nodeid} and ${node.nodeid}; using ${node.nodeid}`,
      });
    }
    aliases.set(node.alias, node);
  }
  const parents = new Map(graph.edges.map((edge) => [edge.rangenode_id, edge.domainnode_id]));
  const cardinalities = new Map(graph.nodegroups.map((group) => [group.nodegroupid, group.cardinality]));
  const name = typeof graph.name === 'string' ? graph.name : (graph.name.en ?? Object.values(graph.name)[0] ?? '');
  const nodes = new Map(graph.nodes.map((node) => [node.nodeid, node]));
  return { name, root: graph.nodes.find((node) => node.istopnode), aliases, nodes, parents, cardinalities, warnings };
}

/** The page template a graph is read from, without `.md`: its own `slug`, else its name in lowercase with every other run of characters as `-`. */
export function pageSlug(graph: GraphJson & { slug?: string }): string {
  return graph.slug ?? indexGraph(graph).name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
