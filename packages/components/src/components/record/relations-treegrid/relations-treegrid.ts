import { brand } from '@starches/contracts';
import { LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { structure } from '../../../styles.js';
import '../treegrid/treegrid.js';
import type { TreegridData, TreegridRow } from '../treegrid/treegrid.js';

/** One related record, as the deleted `<relations-treegrid>` read it. */
export interface RelationsTreegridItem {
  slug: string;
  name?: string;
  predicate: string;
  graphId?: string;
  modelName?: string;
}

export interface RelationsTreegridData {
  outgoing: RelationsTreegridItem[];
  incoming: RelationsTreegridItem[];
  resolveModelName?: (graphId: string) => string | undefined;
}

const COLUMNS = [
  { label: 'Resource Name', width: '45%' },
  { label: 'Model Type', width: '25%' },
  { label: 'Relationship', width: '30%' },
];

function relationRow(item: RelationsTreegridItem, resolveModelName: RelationsTreegridData['resolveModelName']): TreegridRow {
  const modelName = item.modelName || (item.graphId && resolveModelName ? resolveModelName(item.graphId) || '' : '');
  return {
    cells: [
      { text: item.name || '(untitled)', href: `?slug=${encodeURIComponent(item.slug)}&full=true` },
      modelName,
      item.predicate,
    ],
  };
}

/** The relations treegrid external projects place by its unprefixed tag, kept for compatibility: the same `data` and `aria-label` as before, drawn by the treegrid element. */
export class RelationsTreegrid extends LitElement {
  static styles = [structure];

  @property({ attribute: false })
  accessor data: RelationsTreegridData | undefined;

  @property({ attribute: 'aria-label' })
  accessor label: string | null = null;

  render() {
    if (!this.data) return nothing;
    const { outgoing, incoming, resolveModelName } = this.data;
    const groups = [
      { label: 'Outgoing', items: outgoing },
      { label: 'Incoming', items: incoming },
    ].filter((group) => group.items.length > 0);
    const grid: TreegridData = {
      columns: COLUMNS,
      rows: groups.map((group) => ({
        cells: [`${group.label} (${group.items.length})`, '', ''],
        children: group.items.map((item) => relationRow(item, resolveModelName)),
      })),
    };
    const tag = unsafeStatic(`${brand.elementPrefix}-treegrid`);

    return staticHtml`<${tag} label=${this.label || 'Linked Resources'} .data=${grid}></${tag}>`;
  }
}

if (!customElements.get('relations-treegrid')) customElements.define('relations-treegrid', RelationsTreegrid);

declare global {
  interface HTMLElementTagNameMap {
    'relations-treegrid': RelationsTreegrid;
  }
}
