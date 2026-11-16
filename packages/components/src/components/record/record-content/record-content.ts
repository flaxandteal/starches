import { consume } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, html, nothing } from 'lit';
import { state } from 'lit/decorators.js';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';
import '../section/section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-section`);

/** The record's sections from its rendered page plan; nothing until the record has `content`. */
export class RecordContent extends LitElement {
  @consume({ context: recordContext, subscribe: true })
  @state()
  private record?: AssetRecord;

  render() {
    const sections = this.record?.content?.sections;
    if (!sections) return nothing;
    return html`${sections.map((section) => staticHtml`<${sectionTag} .data=${section}></${sectionTag}>`)}`;
  }
}

define('record-content', RecordContent);

type RecordContentTag = Record<`${typeof brand.elementPrefix}-record-content`, RecordContent>;

declare global {
  interface HTMLElementTagNameMap extends RecordContentTag {}
}
