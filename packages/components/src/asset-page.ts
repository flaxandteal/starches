import { ContextProvider } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, css, html } from 'lit';
import { recordContext, type AssetRecord } from './context.js';
import { define } from './define.js';

/** Wraps an asset page and hands its record to the page furniture below it through context. */
export class AssetPage extends LitElement {
  static properties = { record: { attribute: false } };
  static styles = css`:host { display: contents; }`;

  declare record?: AssetRecord;
  private provider = new ContextProvider(this, { context: recordContext });

  willUpdate(): void {
    this.provider.setValue(this.record);
  }

  render() {
    return html`<slot></slot>`;
  }
}

define('asset-page', AssetPage);

type AssetPageTag = Record<`${typeof brand.elementPrefix}-asset-page`, AssetPage>;

declare global {
  interface HTMLElementTagNameMap extends AssetPageTag {}
}
