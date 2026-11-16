import { brand } from '@starches/contracts/runtime';
import { LitElement, html, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { LayoutSheet } from '../../../controllers/layout-sheet.js';
import { card } from '../../../styles/card.js';
import { structure } from '../../../styles/structure.js';
import { define } from '../../../utils/define.js';
import { markdownHtml } from '../../../utils/markdown.js';
import { hasMarkup, pageTemplate, renderLayout } from '../../../utils/page-template.js';
import { safeUrl } from '../../../utils/safe-url.js';

/** Search result card; `data` is the record's meta plus title, url, excerpt, thumbnailUrl, thumbnailAltText, slug and location. */
export class ResultCard extends LitElement {
  static styles = [structure, card];

  @property({ attribute: false })
  data: Record<string, unknown> = {};

  protected layoutSheet = new LayoutSheet(this, 'result-card');

  render() {
    const layout = pageTemplate('result-card');
    // A template holding only a <style> restyles the default markup.
    if (layout && hasMarkup(layout)) return renderLayout(layout, this.data);
    const { title, url, thumbnailUrl, thumbnailAltText, excerpt } = this.data;
    const heading = String(title ?? '');
    const link = url ? safeUrl(String(url)) : undefined;
    const hasImage = Boolean(thumbnailUrl);
    const imageSrc = hasImage ? safeUrl(String(thumbnailUrl)) : undefined;
    const imageAlt = String(thumbnailAltText ?? '');
    const excerptHtml = markdownHtml(String(excerpt ?? ''));

    return html`
      <article part="card">
        ${hasImage ? html`<img part="image" src=${ifDefined(imageSrc)} alt=${imageAlt}>` : nothing}
        <h3 part="title"><a href=${ifDefined(link)}>${heading}</a></h3>
        <div part="excerpt">${excerptHtml}</div>
      </article>
    `;
  }
}

define('result-card', ResultCard);

type ResultCardTag = Record<`${typeof brand.elementPrefix}-result-card`, ResultCard>;

declare global {
  interface HTMLElementTagNameMap extends ResultCardTag {}
}
