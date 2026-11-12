import { ContextConsumer, ContextProvider, createContext } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, type ReactiveControllerHost } from 'lit';
import { property } from 'lit/decorators.js';
import { define } from './define.js';
import { adoptLayoutSheet } from './layout.js';
import { structure, token } from './styles.js';

const openAllContext = createContext<{ open: boolean } | undefined>(Symbol('open-all'));

/** State for an "Open all / Close all" control: `toggle()` opens or closes every accordion below the host, starting from all open. */
export class OpenAllController {
  open = true;
  private provider: ContextProvider<typeof openAllContext>;

  constructor(private host: ReactiveControllerHost & HTMLElement) {
    this.provider = new ContextProvider(host, { context: openAllContext });
  }

  toggle = (): void => {
    this.open = !this.open;
    this.provider.setValue({ open: this.open });
    this.host.requestUpdate();
  };
}

/** One collapsible item on native `<details>`/`<summary>`: the `summary` slot is its heading, the default slot its body. */
export class Accordion extends LitElement {
  static styles = [
    structure,
    css`
      :host { container-type: inline-size; margin-block-end: ${token('space.sm')}; }
      details { border: 1px solid ${token('accordion.border')}; border-radius: ${token('radius.default')}; }
      summary {
        display: flex; align-items: center; justify-content: space-between; gap: ${token('space.sm')};
        padding: ${token('accordion.padding')}; cursor: pointer; list-style: none;
        background: ${token('accordion.summary.background')}; color: ${token('accordion.summary.text')};
      }
      summary::-webkit-details-marker { display: none; }
      summary::after { content: '+'; color: ${token('accordion.icon')}; font-weight: 700; transition: transform 150ms; }
      details[open] > summary::after { content: '\\2212'; transform: rotate(180deg); }
      [part='body'] { padding: ${token('accordion.padding')}; }
    `,
  ];

  @property({ type: Boolean, reflect: true }) accessor open: boolean = false;

  constructor() {
    super();
    new ContextConsumer(this, {
      context: openAllContext,
      subscribe: true,
      callback: (value) => {
        if (value) this.open = value.open;
      },
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'accordion');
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
