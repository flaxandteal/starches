import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts/runtime';
import { LitElement, html, nothing } from 'lit';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext } from './context.js';
import { define } from './utils/define.js';
import './section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-section`);

/** The record's sections from its rendered page plan; nothing until the record has `content`. */
export class RecordContent extends LitElement {
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });

  render() {
    const sections = this.record.value?.content?.sections;
    if (!sections) return nothing;
    return html`${sections.map((section) => staticHtml`<${sectionTag} .data=${section}></${sectionTag}>`)}`;
  }
}

define('record-content', RecordContent);

type RecordContentTag = Record<`${typeof brand.elementPrefix}-record-content`, RecordContent>;

declare global {
  interface HTMLElementTagNameMap extends RecordContentTag {}
}
