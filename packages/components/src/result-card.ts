import { html, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { bind, safeUrl } from './bind.js';
import { define, OverridableElement } from './define.js';
import { brand } from '@starches/contracts';

const css = `
:host { ${brand.cssPrefix}-card-gap: 0.5rem; }
article { display: flex; flex-direction: column; gap: var(${brand.cssPrefix}-card-gap); padding: 1rem; border: 1px solid #767676; }
img { max-width: 100%; height: auto; }
h3 { margin: 0; }
`;

/** Search result card; `data` is the record's meta plus title, url, excerpt, thumbnailUrl, thumbnailAltText, slug and location. */
export class ResultCard extends OverridableElement {
  static componentName = 'result-card';
  static defaultCss = css;

  protected renderDefault(): TemplateResult {
    const { title, url, thumbnailUrl, thumbnailAltText } = this.data;
    const excerpt = document.createDocumentFragment();
    const body = document.createElement('div');
    body.setAttribute('data-markdown', 'excerpt');
    excerpt.append(body);
    bind(excerpt, this.data);
    return html`<article>
      ${thumbnailUrl ? html`<img src=${ifDefined(safeUrl(String(thumbnailUrl)))} alt=${String(thumbnailAltText ?? '')}>` : ''}
      <h3><a href=${ifDefined(url ? safeUrl(String(url)) : undefined)}>${String(title ?? '')}</a></h3>
      ${excerpt}
    </article>`;
  }
}

define('result-card', ResultCard);
