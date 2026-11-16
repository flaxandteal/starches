import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** Previous, "Result n of m" and Next for the search the record was opened from; nothing without a search context. */
export class ResultPager extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      nav {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: ${token('space.md')};
        color: ${token('color.text.default')};
      }

      a,
      .missing {
        display: inline-block;
        box-sizing: border-box;
        min-block-size: 1.5rem;
        min-inline-size: 1.5rem;
        padding: ${token('space.sm')};
      }

      a {
        color: ${token('color.text.link')};
      }

      .missing {
        color: ${token('color.text.muted')};
      }

      p {
        margin: 0;
      }

      a:hover {
        color: ${token('color.text.link-hover')};
      }

      a:visited {
        color: ${token('color.text.link-visited')};
      }
    `,
  ];

  @property()
  label: string = 'Search results';

  @property({ attribute: 'prev-label' })
  prevLabel: string = 'Previous';

  @property({ attribute: 'next-label' })
  nextLabel: string = 'Next';

  @property({ attribute: 'result-label' })
  resultLabel: string = 'Result';

  @property({ attribute: 'of-label' })
  ofLabel: string = 'of';

  @consume({ context: recordContext, subscribe: true })
  @state()
  record?: AssetRecord;

  protected layoutSheet = new LayoutSheet(this, 'result-pager');

  // Slotted links are the template's own; the component only gives them their target and relation.
  updated(): void {
    const navigation = this.record?.navigation;
    const links: [string, string | undefined][] = [['prev', navigation?.prevHref], ['next', navigation?.nextHref]];
    for (const [name, href] of links) {
      const link = this.querySelector<HTMLAnchorElement>(`:scope > a[slot="${name}"]`);
      if (!link || !href) continue;
      link.href = href;
      link.rel = name;
    }
  }

  render() {
    const navigation = this.record?.navigation;
    if (!navigation || navigation.total === undefined) return nothing;
    const { position, total, prevHref, nextHref } = navigation;
    const layout = pageTemplate('result-pager');
    if (layout && hasMarkup(layout)) return renderLayout(layout, { position, total, prevHref, nextHref, prevLabel: this.prevLabel, nextLabel: this.nextLabel });

    return html`<nav aria-label=${this.label} part="pager">
      ${prevHref
        ? html`<slot name="prev"><a part="prev" rel="prev" href=${prevHref}>${this.prevLabel}</a></slot>`
        : html`<span class="missing" part="prev">${this.prevLabel}</span>`}
      <p part="position">${this.resultLabel} ${position} ${this.ofLabel} ${total}</p>
      ${nextHref
        ? html`<slot name="next"><a part="next" rel="next" href=${nextHref}>${this.nextLabel}</a></slot>`
        : html`<span class="missing" part="next">${this.nextLabel}</span>`}
    </nav>`;
  }
}

define('result-pager', ResultPager);

type ResultPagerTag = Record<`${typeof brand.elementPrefix}-result-pager`, ResultPager>;

declare global {
  interface HTMLElementTagNameMap extends ResultPagerTag {}
}
