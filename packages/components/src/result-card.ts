import { LitElement, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { bind, safeUrl } from './bind.js';
import { define } from './define.js';
import { adoptLayoutSheet, hasMarkup, pageTemplate, renderLayout } from './layout.js';
import { card, structure } from './styles.js';

/** Search result card; `data` is the record's meta plus title, url, excerpt, thumbnailUrl, thumbnailAltText, slug and location. */
export class ResultCard extends LitElement {
  static properties = { data: { attribute: false } };
  static styles = [structure, card];

  declare data: Record<string, unknown>;

  constructor() {
    super();
    this.data = {};
  }

  connectedCallback(): void {
    super.connectedCallback();
    adoptLayoutSheet(this, 'result-card');
  }

  render() {
    const layout = pageTemplate('result-card');
    // A template holding only a <style> restyles the default markup.
    if (layout && hasMarkup(layout)) return renderLayout(layout, this.data);
    const { title, url, thumbnailUrl, thumbnailAltText } = this.data;
    const excerpt = document.createDocumentFragment();
    const body = document.createElement('div');
    body.setAttribute('data-markdown', 'excerpt');
    body.part.add('excerpt');
    excerpt.append(body);
    bind(excerpt, this.data);
    return html`<article part="card">
      ${thumbnailUrl ? html`<img part="image" src=${ifDefined(safeUrl(String(thumbnailUrl)))} alt=${String(thumbnailAltText ?? '')}>` : ''}
      <h3 part="title"><a href=${ifDefined(url ? safeUrl(String(url)) : undefined)}>${String(title ?? '')}</a></h3>
      ${excerpt}
    </article>`;
  }
}

define('result-card', ResultCard);
