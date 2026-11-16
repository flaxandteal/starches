import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { openAllContext, type OpenAll } from '../../../context/open-all.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';
import { define } from '../../../utils/define.js';

/** One collapsible item on native `<details>`/`<summary>`: the `summary` slot is its heading, the default slot its body. */
export class Accordion extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
        margin-block-end: ${token('space.sm')};
      }

      details {
        border: 1px solid ${token('accordion.border')};
        border-radius: ${token('radius.default')};
      }

      summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: ${token('space.sm')};
        padding: ${token('accordion.padding')};
        list-style: none;
        color: ${token('accordion.summary.text')};
        background: ${token('accordion.summary.background')};
        cursor: pointer;
      }

      [part='body'] {
        padding: ${token('accordion.padding')};
      }

      summary::-webkit-details-marker {
        display: none;
      }

      summary::after {
        content: '+';
        font-weight: 700;
        color: ${token('accordion.icon')};
        transition: transform 150ms;
      }

      details[open] > summary::after {
        content: '\\2212';
        transform: rotate(180deg);
      }
    `,
  ];

  @property({ type: Boolean, reflect: true })
  open = false;

  @consume({ context: openAllContext, subscribe: true })
  @state()
  openAll?: OpenAll;

  protected layoutSheet = new LayoutSheet(this, 'accordion');

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('openAll') && this.openAll) this.open = this.openAll.open;
  }

  private onToggle(event: Event): void {
    this.open = (event.target as HTMLDetailsElement).open;
  }

  render() {
    return html`
      <details part="details" ?open=${this.open} @toggle=${this.onToggle}>
        <summary part="summary"><slot name="summary"></slot></summary>
        <div part="body"><slot></slot></div>
      </details>
    `;
  }
}

define('accordion', Accordion);

type AccordionTag = Record<`${typeof brand.elementPrefix}-accordion`, Accordion>;

declare global {
  interface HTMLElementTagNameMap extends AccordionTag {}
}
