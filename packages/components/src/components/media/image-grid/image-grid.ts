import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html } from 'lit';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** Lays out the figures placed inside it as a grid whose column count follows its own width. */
export class ImageGrid extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      .grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: ${token('space.md')};
      }

      @container (min-width: 30rem) {
        .grid {
          grid-template-columns: repeat(2, 1fr);
        }
      }

      @container (min-width: 48rem) {
        .grid {
          grid-template-columns: repeat(3, 1fr);
        }
      }
    `,
  ];

  render() {
    return html`<div class="grid" part="grid"><slot></slot></div>`;
  }
}

define('image-grid', ImageGrid);

type ImageGridTag = Record<`${typeof brand.elementPrefix}-image-grid`, ImageGrid>;

declare global {
  interface HTMLElementTagNameMap extends ImageGridTag {}
}
