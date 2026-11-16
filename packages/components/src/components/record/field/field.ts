import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { RenderedField } from '@starches/templates/runtime';
import { define } from '../../../utils/define.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { formatValues, hasHandlers, renderField } from '../../../utils/field-values.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** One planned field as its own definition list: the label, then each value. */
export class Field extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      dl {
        margin: 0;
        color: ${token('color.text.default')};
      }

      dt {
        font-weight: 700;
      }

      dd {
        margin: 0;
      }

      a {
        color: ${token('color.text.link')};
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
  data: RenderedField | undefined;

  /** `data`, then `data` with its handler values formatted once they are. */
  @state()
  shown: RenderedField | undefined;

  protected layoutSheet = new LayoutSheet(this, 'field');

  willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('data')) return;
    const field = this.data;
    this.shown = field;
    if (field && hasHandlers(field)) {
      formatValues(field).then((formatted) => {
        if (this.data === field) this.shown = formatted;
      });
    }
  }

  render() {
    const field = this.shown;
    return field ? html`<dl part="list">${renderField(field)}</dl>` : nothing;
  }
}

define('field', Field);

type FieldTag = Record<`${typeof brand.elementPrefix}-field`, Field>;

declare global {
  interface HTMLElementTagNameMap extends FieldTag {}
}
