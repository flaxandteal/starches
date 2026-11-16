import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { sectionSlug } from '../../../utils/section-slug.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';
import '../../layout/notice/notice.js';
import '../record-section/record-section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-record-section`);
const noticeTag = unsafeStatic(`${brand.elementPrefix}-notice`);

/** The record's page-plan sections as tabs (WAI-ARIA tabs: arrow keys, Home and End, one tab stop); a notice when the model has no plan. */
export class RecordTabs extends LitElement {
  static styles = [
    structure,
    css`
      [role='tablist'] {
        display: flex;
        flex-wrap: wrap;
        gap: ${token('tabs.gap')};
        border-block-end: 1px solid ${token('tabs.tab.border')};
      }

      [role='tab'] {
        padding: ${token('space.sm')} ${token('space.md')};
        border: 0;
        border-block-end: ${token('tabs.indicator.width')} solid transparent;
        min-block-size: 1.5rem;
        font: inherit;
        text-decoration: underline;
        text-underline-offset: 0.18em;
        color: ${token('tabs.tab.text')};
        background: ${token('tabs.tab.background')};
        cursor: pointer;
      }

      [role='tabpanel'] {
        padding-block: ${token('space.md')};
      }

      [role='tab'][aria-selected='true'] {
        border-block-end-color: ${token('tabs.indicator.color')};
        font-weight: 700;
        text-decoration: none;
        color: ${token('tabs.active.text')};
        background: ${token('tabs.active.background')};
      }
    `,
  ];

  @property()
  label: string = 'Record sections';

  @property({ attribute: 'empty-label' })
  emptyLabel: string = 'This record has no page set up yet.';

  @state()
  selected: number = 0;

  @consume({ context: recordContext, subscribe: true })
  @state()
  private record?: AssetRecord;

  private async onKeydown(event: KeyboardEvent): Promise<void> {
    const count = this.record?.content?.sections.length ?? 0;
    const targets: Record<string, number> = { ArrowRight: this.selected + 1, ArrowLeft: this.selected - 1 + count, Home: 0, End: count - 1 };
    if (!(event.key in targets) || count === 0) return;
    event.preventDefault();
    this.selected = targets[event.key] % count;
    await this.updateComplete;
    this.shadowRoot!.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!.focus();
  }

  render() {
    const record = this.record;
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
