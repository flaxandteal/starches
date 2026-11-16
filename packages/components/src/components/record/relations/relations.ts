import { consume } from '@lit/context';
import { Task } from '@lit/task';
import { brand } from '@starches/contracts/runtime';
import type { RosMadairRelations, Relation } from '@starches/ros-madair';
import { LitElement, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { consumeInstance } from '../../../context/instance.js';
import { recordContext, type AssetRecord } from '../../../context/record.js';
import { define } from '../../../utils/define.js';

type ModelName = (graphId: string) => string | undefined;

/** The current record's related records, grouped by relationship, each group a native disclosure. */
export class Relations extends LitElement {
  @property()
  label: string = 'Related resources';

  @consume({ context: recordContext, subscribe: true })
  @state()
  private record?: AssetRecord;

  private instance = consumeInstance(this);

  private related = new Task(this, {
    args: () => [this.record?.id, this.instance.value] as const,
    task: async ([id, instance]) => {
      if (!id || !instance) return [];
      const provider = await instance.get<RosMadairRelations | undefined>('relations');
      const modelName = await instance.get<ModelName | undefined>('modelName');
      const relations = (await provider?.related(id)) ?? [];
      return relations.map((rel) => ({
        ...rel,
        modelName: rel.modelName || (rel.graphId && modelName?.(rel.graphId)) || '',
      }));
    },
  });

  protected createRenderRoot(): HTMLElement {
    return this;
  }

  render() {
    const publicView = this.record?.publicView ?? false;
    const suffix = publicView ? '' : '&full=true';
    const href = (rel: Relation) => `?slug=${encodeURIComponent(rel.slug)}${suffix}`;

    return this.related.render({
      pending: () => (this.record
        ? html`<span class="related-resources-banner__spinner" role="status" aria-label="Loading"></span>`
        : nothing),
      error: () => nothing,
      complete: (relations) => {
        if (relations.length === 0) return nothing;
        const groups = new Map<string, Relation[]>();
        for (const rel of relations) groups.set(rel.predicate, [...(groups.get(rel.predicate) ?? []), rel]);
        return html`
          <div class=${publicView ? 'accordion-item' : 'related-resources-banner'}>
            <h2 class="related-resources-banner__label">${this.label} <span class="related-resources-banner__count">(${relations.length})</span></h2>
            ${[...groups].map(([predicate, members]) => html`
              <details class="related-resources-banner__group" open>
                <summary class="related-resources-banner__predicate">${predicate} (${members.length})</summary>
                <ul class="related-resources-banner__list">
                  ${members.map((rel) => html`
                    <li>
                      <span class="related-resources-banner__dir" aria-hidden="true">${rel.direction === 'incoming' ? '←' : '→'}</span>
                      <span class="related-resources-banner__name"><a href=${href(rel)}>${rel.name || '(untitled)'}</a></span>
                      <span class="related-resources-banner__model">${rel.modelName}</span>
                    </li>`)}
                </ul>
              </details>`)}
          </div>`;
      },
    });
  }
}

define('relations', Relations);

type RelationsTag = Record<`${typeof brand.elementPrefix}-relations`, Relations>;

declare global {
  interface HTMLElementTagNameMap extends RelationsTag {}
}
