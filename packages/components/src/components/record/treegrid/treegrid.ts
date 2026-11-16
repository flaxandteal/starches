import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { safeUrl } from '../../../utils/safe-url.js';
import { TreegridNavigation } from '../../../controllers/treegrid-navigation.js';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

export interface TreegridColumn {
  label: string;
  width?: string;
}

/** A cell as text, or with a tooltip, a class, a link or a pill. */
export type TreegridCell =
  | string
  | null
  | undefined
  | { text?: string; title?: string; className?: string; pill?: boolean; href?: string };

/** A row, its children and whether it starts open (default: open). `value` is for a `renderRow` hook, which the element never reads. */
export interface TreegridRow {
  cells?: TreegridCell[];
  children?: TreegridRow[];
  expanded?: boolean;
  value?: unknown;
}

export interface TreegridData {
  ariaLabel?: string;
  columns: TreegridColumn[];
  rows: TreegridRow[];
}

/** Renders one row's cell contents, one per column, in place of `row.cells`. */
export type RenderRow = (row: TreegridRow, level: number) => unknown[];

interface ShownRow {
  row: TreegridRow;
  key: string;
  level: number;
  posInSet: number;
  setSize: number;
  expandable: boolean;
  open: boolean;
  hidden: boolean;
}

interface ShownCell {
  content: unknown;
  title?: string;
  className?: string;
}

// Generated to a depth deep Arches graphs reach, since CSS cannot read aria-level as a length.
const INDENTS = Array.from({ length: 29 }, (_, i) => i + 2)
  .map((level) => `tr[aria-level="${level}"] > td:first-child { padding-inline-start: ${(level - 1) * 2.5}ch; }`)
  .join('\n');

function defaultCell(cell: TreegridCell): ShownCell {
  if (cell == null || typeof cell === 'string') return { content: cell ?? '' };
  const text = cell.text ?? '';
  let content: unknown = text;
  if (cell.href) content = html`<a href=${safeUrl(cell.href) ?? nothing}>${text}</a>`;
  else if (cell.pill) content = html`<span class="pill">${text}</span>`;
  return { content, title: cell.title, className: cell.className };
}

/** A W3C APG treegrid of `data.rows`, with one tab stop and full keyboard navigation; `renderRow` replaces how each row's cells are drawn. */
export class Treegrid extends LitElement {
  static styles = [
    structure,
    css`
      table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: ${token('font.size.sm')};
      }

      th,
      td {
        padding: ${token('space.xs')};
        overflow-wrap: break-word;
        vertical-align: top;
        text-align: start;
      }

      th {
        border-block-end: ${token('stroke.accent')} solid ${token('color.border.strong')};
        font-weight: 600;
        color: ${token('color.text.default')};
        background: ${token('color.surface.raised')};
      }

      th + th,
      td + td {
        padding-inline-start: 1ch;
      }

      tbody tr {
        color: ${token('color.text.default')};
        background: ${token('color.surface.card')};
        cursor: default;
      }

      tbody tr:nth-child(even) {
        background: ${token('color.surface.raised')};
      }

      .expander {
        display: inline-block;
        width: 1ch;
        height: 1ch;
        margin-inline-end: 1ch;
        transition: transform 0.3s;
      }

      a {
        color: ${token('color.text.link')};
      }

      img {
        max-width: 100%;
        height: auto;
      }

      .pill {
        display: inline-block;
        padding: 0 ${token('space.xs')};
        border-radius: ${token('radius.default')};
        font-family: monospace;
        font-weight: 600;
        color: ${token('color.action.primary-text')};
        background: ${token('color.action.primary')};
      }

      ${unsafeCSS(INDENTS)}

      tr[aria-expanded] .expander {
        background: currentColor;
        cursor: pointer;
        clip-path: polygon(10% 0, 10% 100%, 100% 50%);
      }

      tr[aria-expanded='true'] .expander {
        transform: rotate(90deg);
      }

      a:hover {
        color: ${token('color.text.link-hover')};
      }

      a:visited {
        color: ${token('color.text.link-visited')};
      }
    `,
  ];

  @property({ attribute: false })
  data: TreegridData | undefined;

  @property({ attribute: false })
  renderRow: RenderRow | undefined;

  @property()
  label: string | undefined;

  private nav = new TreegridNavigation(this);
  private expandedAll = false;

  willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('data') || changed.has('renderRow')) {
      this.expandedAll = false;
      this.nav.reset();
    }
  }

  // A column width is known only at run time; set through the CSSOM, it needs no inline style the CSP would refuse.
  updated(): void {
    const columns = this.data?.columns ?? [];
    this.renderRoot.querySelectorAll('col').forEach((col, i) => {
      col.style.width = columns[i]?.width ?? '';
    });
  }

  /** Opens every row, or, called again, puts every row back as the data starts it; true while all are open. */
  toggleExpandAll(): boolean {
    this.expandedAll = !this.expandedAll;
    if (this.expandedAll) {
      this.nav.expandAll();
    } else {
      this.nav.reset();
      this.requestUpdate();
    }
    return this.expandedAll;
  }

  render() {
    if (!this.data) return nothing;
    const columns = this.data.columns ?? [];
    const label = this.label || this.data.ariaLabel || 'Tree Grid';
    const rows = this.shownRows(this.data.rows ?? [], 1, '', false);

    return html`
      <table role="treegrid" aria-label=${label}>
        <colgroup>${columns.map(() => html`<col />`)}</colgroup>
        <thead>
          <tr>${columns.map((column) => html`<th scope="col">${column.label}</th>`)}</tr>
        </thead>
        <tbody @keydown=${this.nav.onKeyDown} @click=${this.nav.onClick} @dblclick=${this.nav.onDblClick} @focusin=${this.nav.onFocusIn}>
          ${rows.map((shown) => html`
            <tr
              role="row"
              data-key=${shown.key}
              aria-level=${shown.level}
              aria-posinset=${shown.posInSet}
              aria-setsize=${shown.setSize}
              aria-expanded=${shown.expandable ? String(shown.open) : nothing}
              ?hidden=${shown.hidden}
            >
              ${this.cells(shown).map((cell, i) => html`
                <td role="gridcell" title=${cell.title ?? nothing} class=${cell.className ?? nothing}>${i === 0 ? html`<span class="expander" data-expander aria-hidden="true"></span>` : nothing}${cell.content}</td>
              `)}
            </tr>
          `)}
        </tbody>
      </table>
    `;
  }

  private shownRows(rows: TreegridRow[], level: number, parentKey: string, hidden: boolean): ShownRow[] {
    const shown: ShownRow[] = [];
    rows.forEach((row, i) => {
      const key = parentKey ? `${parentKey}.${i}` : `${i}`;
      const children = row.children ?? [];
      const expandable = children.length > 0;
      const open = expandable && this.nav.isOpen(key, row.expanded !== false);
      shown.push({ row, key, level, posInSet: i + 1, setSize: rows.length, expandable, open, hidden });
      if (expandable) shown.push(...this.shownRows(children, level + 1, key, hidden || !open));
    });
    return shown;
  }

  private cells({ row, level }: ShownRow): ShownCell[] {
    if (this.renderRow) return this.renderRow(row, level).map((content) => ({ content }));
    return (row.cells ?? []).map((cell) => defaultCell(cell));
  }
}

define('treegrid', Treegrid);

type TreegridTag = Record<`${typeof brand.elementPrefix}-treegrid`, Treegrid>;

declare global {
  interface HTMLElementTagNameMap extends TreegridTag {}
}
