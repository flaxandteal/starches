import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, css, html, nothing } from 'lit';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext } from './context.js';
import { define } from './define.js';
import { sectionSlug } from './record-section.js';
import { structure, token } from './styles.js';
import './notice.js';
import './record-section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-record-section`);
const noticeTag = unsafeStatic(`${brand.elementPrefix}-notice`);

/** The record's page-plan sections as tabs (WAI-ARIA tabs: arrow keys, Home and End, one tab stop); a notice when the model has no plan. */
export class RecordTabs extends LitElement {
  static properties = {
    label: {},
    emptyLabel: { attribute: 'empty-label' },
    selected: { state: true },
  };
  static styles = [
    structure,
    css`
      [role='tablist'] { display: flex; flex-wrap: wrap; gap: ${token('space.sm')}; border-block-end: 1px solid ${token('color.border.strong')}; }
      [role='tab'] {
        min-block-size: 1.5rem; padding: ${token('space.sm')}; border: 0; border-block-end: 3px solid transparent;
        background: none; color: ${token('color.text.link')}; font: inherit; cursor: pointer;
      }
      [role='tab'][aria-selected='true'] { border-block-end-color: currentColor; color: ${token('color.text.default')}; font-weight: 700; }
      [role='tabpanel'] { padding-block: ${token('space.md')}; }
    `,
  ];

  declare label: string;
  declare emptyLabel: string;
  declare selected: number;
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });

  constructor() {
    super();
    this.label = 'Record sections';
    this.emptyLabel = 'This record has no page set up yet.';
    this.selected = 0;
  }

  private async onKeydown(event: KeyboardEvent): Promise<void> {
    const count = this.record.value?.content?.sections.length ?? 0;
    const targets: Record<string, number> = { ArrowRight: this.selected + 1, ArrowLeft: this.selected - 1 + count, Home: 0, End: count - 1 };
    if (!(event.key in targets) || count === 0) return;
    event.preventDefault();
    this.selected = targets[event.key] % count;
    await this.updateComplete;
    this.shadowRoot!.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!.focus();
  }

  render() {
    const record = this.record.value;
    if (!record) return nothing;
    const sections = record.content?.sections;
    if (!sections) return staticHtml`<${noticeTag} message=${this.emptyLabel}></${noticeTag}>`;
    const selected = Math.min(this.selected, sections.length - 1);

    return html`
      <div role="tablist" part="tablist" aria-label=${this.label} @keydown=${this.onKeydown}>
        ${sections.map((section, index) => html`
          <button type="button" role="tab" part="tab" id="tab-${index}" aria-controls="panel-${index}"
            aria-selected=${String(index === selected)} tabindex=${index === selected ? 0 : -1}
            @click=${() => { this.selected = index; }}>${section.title}</button>
        `)}
      </div>
      ${sections.map((section, index) => staticHtml`
        <div role="tabpanel" part="panel" id="panel-${index}" aria-labelledby="tab-${index}" tabindex="0" ?hidden=${index !== selected}>
          <${sectionTag} name=${sectionSlug(section.title)}></${sectionTag}>
        </div>
      `)}
    `;
  }
}

define('record-tabs', RecordTabs);

type RecordTabsTag = Record<`${typeof brand.elementPrefix}-record-tabs`, RecordTabs>;

declare global {
  interface HTMLElementTagNameMap extends RecordTabsTag {}
}
