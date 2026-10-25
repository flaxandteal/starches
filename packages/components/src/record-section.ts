import { ContextConsumer } from '@lit/context';
import { brand } from '@starches/contracts';
import { LitElement, nothing } from 'lit';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { recordContext } from './context.js';
import { define } from './define.js';
import { structure } from './styles.js';
import './section.js';

const sectionTag = unsafeStatic(`${brand.elementPrefix}-section`);

/** The `name` a section of the page plan goes by: its title in lowercase, words joined by hyphens. */
export function sectionSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** One section of the record's page plan, picked by `name`; nothing while the record has no section of that name. */
export class RecordSection extends LitElement {
  static properties = { name: {} };
  static styles = structure;

  declare name?: string;
  private record = new ContextConsumer(this, { context: recordContext, subscribe: true });

  render() {
    const section = this.record.value?.content?.sections.find((candidate) => sectionSlug(candidate.title) === this.name);
    return section ? staticHtml`<${sectionTag} .data=${section}></${sectionTag}>` : nothing;
  }
}

define('record-section', RecordSection);

type RecordSectionTag = Record<`${typeof brand.elementPrefix}-record-section`, RecordSection>;

declare global {
  interface HTMLElementTagNameMap extends RecordSectionTag {}
}
