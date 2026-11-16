import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import { rendersInLight } from '../../../utils/page-template.js';
import { sectionSlug } from '../../../utils/section-slug.js';
import { structure } from '../../../styles/structure.js';
import '../section/section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-section`);

/** One section of the record's page plan, picked by `name`; nothing while the record has no section of that name. */
export class RecordSection extends LitElement {
  static styles = structure;

  @property()
  name: string | undefined;

  @consume({ context: recordContext, subscribe: true })
  @state()
  private record?: AssetRecord;

  // A light-DOM section inside this element's shadow root would still be out of reach of the page's stylesheets.
  createRenderRoot() {
    return rendersInLight('section') ? this : super.createRenderRoot();
  }

  render() {
    const section = this.record?.content?.sections.find((candidate) => sectionSlug(candidate.title) === this.name);
    return section ? staticHtml`<${sectionTag} .data=${section}></${sectionTag}>` : nothing;
  }
}

define('record-section', RecordSection);

type RecordSectionTag = Record<`${typeof brand.elementPrefix}-record-section`, RecordSection>;

declare global {
  interface HTMLElementTagNameMap extends RecordSectionTag {}
}
