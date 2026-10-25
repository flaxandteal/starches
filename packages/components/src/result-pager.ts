import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { recordContext } from './context.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { structure, token } from './styles.js';

/** Previous, "Result n of m" and Next for the search the record was opened from; nothing without a search context. */
export class ResultPager extends LitElement {
  static properties = {
    label: {},
    prevLabel: { attribute: 'prev-label' },
    nextLabel: { attribute: 'next-label' },
    resultLabel: { attribute: 'result-label' },
    ofLabel: { attribute: 'of-label' },
  };
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; }
      nav { display: flex; flex-wrap: wrap; align-items: center; gap: ${token('space.md')}; color: ${token('color.text.default')}; }
      p { margin: 0; }
      a, .missing { display: inline-block; box-sizing: border-box; min-block-size: 1.5rem; min-inline-size: 1.5rem; padding: ${token('space.sm')}; }
      a { color: ${token('color.text.link')}; }
      a:hover { color: ${token('color.text.link-hover')}; }
      a:visited { color: ${token('color.text.link-visited')}; }
      .missing { color: ${token('color.text.muted')}; }
    `,
  ];

  declare label: string;
  declare prevLabel: string;
  declare nextLabel: string;
  declare resultLabel: string;
  declare ofLabel: string;
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });

  constructor() {
    super();
    this.label = 'Search results';
    this.prevLabel = 'Previous';
    this.nextLabel = 'Next';
    this.resultLabel = 'Result';
    this.ofLabel = 'of';
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'result-pager');
  }

  // Slotted links are the template's own; the component only gives them their target and relation.
  updated(): void {
    const navigation = this.record.value?.navigation;
    const links: [string, string | undefined][] = [['prev', navigation?.prevHref], ['next', navigation?.nextHref]];
    for (const [name, href] of links) {
      const link = this.querySelector<HTMLAnchorElement>(`:scope > a[slot="${name}"]`);
      if (!link || !href) continue;
      link.href = href;
      link.rel = name;
    }
  }

  render() {
    const navigation = this.record.value?.navigation;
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
