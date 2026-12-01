import { staticTypes } from './alizarin-loader.js';

type StaticNode = staticTypes.StaticNode;
type StaticNodegroup = staticTypes.StaticNodegroup;
type StaticGraph = staticTypes.StaticGraph;

/** One card, with its widgets and child cards. */
export interface CardTreeNode {
  cardId: string;
  name: string;
  description: string;
  nodegroupId: string;
  nodegroupAlias: string;
  sortorder: number;
  visible: boolean;
  active: boolean;
  cardinality: '1' | 'n';
  widgets: WidgetInfo[];
  children: CardTreeNode[];
  /** Path of aliases from the parent card's nodegroup root to this card's
   *  nodegroup root, through intermediate semantic nodes. Empty when the
   *  nodegroup root is a direct child of the parent's root (common case). */
  parentAccessPath: string[];
}

interface WidgetInfo {
  nodeId: string;
  nodeAlias: string;
  nodegroupId: string;
  label: string;
  sortorder: number;
  visible: boolean;
  /** Path of node aliases from nodegroup root to this widget's node.
   *  Empty array means the widget IS the nodegroup root node. */
  accessPath: string[];
  /** True when the widget's node is the nodegroup root itself. */
  isRootNode: boolean;
}

/**
 * The aliases of the nodes on the shortest path from `fromId` to `toId`, walking the
 * parent-to-child edges `allowEdge` accepts. Falls back to `[toId's alias]` (direct access).
 */
function aliasPath(
  fromId: string,
  toId: string,
  edges: any[],
  nodesById: Map<string, StaticNode>,
  allowEdge: (edge: any, domNode: StaticNode, ranNode: StaticNode) => boolean
): string[] {
  const children = new Map<string, string[]>();
  for (const e of edges) {
    const domNode = nodesById.get(e.domainnode_id);
    const ranNode = nodesById.get(e.rangenode_id);
    if (!domNode || !ranNode || !allowEdge(e, domNode, ranNode)) continue;
    if (!children.has(e.domainnode_id)) children.set(e.domainnode_id, []);
    children.get(e.domainnode_id)!.push(e.rangenode_id);
  }

  const queue: { nodeId: string; path: string[] }[] = [{ nodeId: fromId, path: [] }];
  const visited = new Set<string>([fromId]);
  while (queue.length > 0) {
    const { nodeId, path } = queue.shift()!;
    for (const childId of (children.get(nodeId) || [])) {
      if (visited.has(childId)) continue;
      visited.add(childId);
      const newPath = [...path, nodesById.get(childId)?.alias || ''];
      if (childId === toId) return newPath;
      queue.push({ nodeId: childId, path: newPath });
    }
  }

  const alias = nodesById.get(toId)?.alias || '';
  return alias ? [alias] : [];
}

/**
 * Build a card tree from graph.cards and graph.cards_x_nodes_x_widgets.
 *
 * Each card maps 1:1 to a nodegroup. The tree hierarchy comes from
 * nodegroup parent-child relationships (which mirror the card hierarchy).
 * Each card's widgets come from cards_x_nodes_x_widgets.
 */
export function buildCardTree(
  graph: StaticGraph,
  nodesById: Map<string, StaticNode>,
  nodegroups: Map<string, StaticNodegroup>
): CardTreeNode[] {
  const cards: any[] = Array.isArray(graph.cards) ? graph.cards : [];
  const widgets: any[] = Array.isArray(graph.cards_x_nodes_x_widgets)
    ? graph.cards_x_nodes_x_widgets
    : [];
  const edges: any[] = Array.isArray(graph.edges) ? graph.edges : [];

  // Index widgets by card_id (from cards_x_nodes_x_widgets)
  const widgetsByCard = new Map<string, WidgetInfo[]>();
  for (const w of widgets) {
    const cardId = w.card_id;
    const node = nodesById.get(w.node_id);
    if (!node) continue;

    const nodegroupId = node.nodegroup_id || '';
    const isRootNode = w.node_id === nodegroupId;
    const inNodegroup = (_edge: any, dom: StaticNode, ran: StaticNode) =>
      dom.nodegroup_id === nodegroupId && ran.nodegroup_id === nodegroupId;
    const accessPath = isRootNode ? [] : aliasPath(nodegroupId, w.node_id, edges, nodesById, inNodegroup);

    const info: WidgetInfo = {
      nodeId: w.node_id,
      nodeAlias: node.alias || '',
      nodegroupId,
      label: w.label?.toString?.() || node.name || node.alias || '',
      sortorder: w.sortorder ?? 0,
      visible: w.visible !== false,
      accessPath,
      isRootNode,
    };

    if (!widgetsByCard.has(cardId)) {
      widgetsByCard.set(cardId, []);
    }
    widgetsByCard.get(cardId)!.push(info);
  }

  // Sort widgets within each card by sortorder
  for (const ws of widgetsByCard.values()) {
    ws.sort((a, b) => a.sortorder - b.sortorder);
  }

  // Build CardTreeNodes, indexed by nodegroup_id for parent lookup
  const cardNodesByNodegroup = new Map<string, CardTreeNode>();

  const cardNodes: CardTreeNode[] = cards
    .filter(c => c.active !== false)
    .map(c => {
      const nodegroupId = c.nodegroup_id;
      const nodegroup = nodegroups.get(nodegroupId);

      // Find the semantic node that is the nodegroup root
      let nodegroupAlias = '';
      for (const [, node] of nodesById) {
        if (node.nodegroup_id === nodegroupId && node.nodeid === nodegroupId) {
          nodegroupAlias = node.alias || '';
          break;
        }
      }

      const cardNode: CardTreeNode = {
        cardId: c.cardid,
        name: c.name?.toString?.() || '',
        description: c.description?.toString?.() || '',
        nodegroupId,
        nodegroupAlias,
        sortorder: c.sortorder ?? 0,
        visible: c.visible !== false,
        active: c.active !== false,
        cardinality: nodegroup?.cardinality === 'n' ? 'n' : '1',
        widgets: widgetsByCard.get(c.cardid) || [],
        children: [],
        parentAccessPath: [],  // computed after hierarchy is built
      };

      // 1:1 card-to-nodegroup — store single card per nodegroup
      cardNodesByNodegroup.set(nodegroupId, cardNode);
      return cardNode;
    });

  // Build hierarchy from nodegroup parent-child relationships
  const rootCards: CardTreeNode[] = [];
  for (const cardNode of cardNodes) {
    const nodegroup = nodegroups.get(cardNode.nodegroupId);
    const parentNodegroupId = nodegroup?.parentnodegroup_id;

    if (!parentNodegroupId) {
      rootCards.push(cardNode);
    } else {
      const parentCard = cardNodesByNodegroup.get(parentNodegroupId);
      if (parentCard) {
        // Compute path from parent nodegroup root to this card's nodegroup root
        cardNode.parentAccessPath = aliasPath(
          parentNodegroupId, cardNode.nodegroupId, edges, nodesById,
          (edge, dom, ran) => dom.nodegroup_id === parentNodegroupId
            && (ran.nodegroup_id === parentNodegroupId || edge.rangenode_id === cardNode.nodegroupId)
        );
        parentCard.children.push(cardNode);
      } else {
        rootCards.push(cardNode);
      }
    }
  }

  // Sort at each level
  rootCards.sort((a, b) => a.sortorder - b.sortorder);
  for (const card of cardNodes) {
    card.children.sort((a, b) => a.sortorder - b.sortorder);
  }

  return rootCards;
}
