/** Renders a resource's relations (banner or accordion) from a relations provider. */
import type { RosMadairRelations, Relation } from '@starches/ros-madair';

export type { Relation, ModelResource, ModelResourceSearch } from '@starches/ros-madair';

export async function loadAndRenderRelations(
  resourceInstanceId: string,
  provider: Pick<RosMadairRelations, 'related'>,
  publicView: boolean = false,
  resolveModelName?: (graphId: string) => string | undefined,
): Promise<void> {
  const accordionContainer = document.getElementById('related-resources-accordion');

  // Show banner with loading spinner while fetching (non-public view)
  const banner = document.getElementById('related-resources-banner');
  const countEl = banner?.querySelector('.related-resources-banner__count');
  if (banner && countEl) {
    countEl.innerHTML = '<span class="related-resources-banner__spinner" aria-label="Loading"></span>';
    banner.removeAttribute('hidden');
  }

  try {
    console.debug('[relations] fetching for', resourceInstanceId);
    const relations = await provider.related(resourceInstanceId);
    console.debug('[relations] found', relations.length, 'relations', relations);
    if (relations.length === 0) {
      if (banner) banner.setAttribute('hidden', '');
      if (countEl) countEl.innerHTML = '';
      return;
    }

    if (publicView && accordionContainer) {
      // Public view: render as accordion item in Further Information
      renderRelationsAccordion(relations, resolveModelName, accordionContainer);
    } else {
      // Non-public / fallback: populate the expandable banner
      renderRelationsBanner(relations, resolveModelName, publicView);
    }
  } catch (err) {
    console.warn('[relations]', err);
    if (banner) banner.setAttribute('hidden', '');
    if (countEl) countEl.innerHTML = '';
  }
}

function renderRelationsBanner(
  relations: Relation[],
  resolveModelName?: (graphId: string) => string | undefined,
  publicView: boolean = false,
): void {
  const banner = document.getElementById('related-resources-banner');
  if (!banner) return;

  const countEl = banner.querySelector('.related-resources-banner__count');
  const contentEl = document.getElementById('related-resources-banner__content');
  const toggleBtn = banner.querySelector('.related-resources-banner__toggle');
  if (!countEl || !contentEl || !toggleBtn) return;

  countEl.textContent = `(${relations.length})`;

  // Build a columnar list of related resources
  const list = document.createElement('ul');
  list.className = 'related-resources-banner__list';

  for (const rel of relations) {
    const li = document.createElement('li');

    const dirSpan = document.createElement('span');
    dirSpan.className = 'related-resources-banner__dir';
    dirSpan.textContent = rel.direction === 'incoming' ? '\u2190' : '\u2192';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'related-resources-banner__name';
    const a = document.createElement('a');
    a.href = publicView
      ? `?slug=${encodeURIComponent(rel.slug)}`
      : `?slug=${encodeURIComponent(rel.slug)}&full=true`;
    a.textContent = rel.name || '(untitled)';
    nameSpan.appendChild(a);

    const predSpan = document.createElement('span');
    predSpan.className = 'related-resources-banner__predicate';
    predSpan.textContent = rel.predicate;

    const modelSpan = document.createElement('span');
    modelSpan.className = 'related-resources-banner__model';
    const modelName = rel.modelName
      || (rel.graphId && resolveModelName ? (resolveModelName(rel.graphId) || '') : '');
    modelSpan.textContent = modelName;

    li.appendChild(dirSpan);
    li.appendChild(nameSpan);
    li.appendChild(predSpan);
    li.appendChild(modelSpan);
    list.appendChild(li);
  }

  contentEl.appendChild(list);
  banner.removeAttribute('hidden');

  // Toggle expand/collapse
  toggleBtn.addEventListener('click', () => {
    const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
    toggleBtn.setAttribute('aria-expanded', String(!expanded));
    contentEl.hidden = expanded;
  });
}

function renderRelationsAccordion(
  relations: Relation[],
  resolveModelName?: (graphId: string) => string | undefined,
  container?: HTMLElement,
): void {
  if (!container) return;

  const id = 'related-resources';
  const item = document.createElement('div');
  item.className = 'accordion-item';

  const header = document.createElement('h2');
  header.className = 'accordion-header';
  header.id = `heading-${id}`;

  const btn = document.createElement('button');
  btn.className = 'accordion-button';
  btn.type = 'button';
  btn.setAttribute('data-bs-toggle', 'collapse');
  btn.setAttribute('data-bs-target', `#collapse-${id}`);
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-controls', `collapse-${id}`);
  btn.textContent = `Linked Resources (${relations.length})`;
  header.appendChild(btn);

  const collapse = document.createElement('div');
  collapse.id = `collapse-${id}`;
  collapse.className = 'accordion-collapse collapse show';
  collapse.setAttribute('aria-labelledby', `heading-${id}`);
  collapse.setAttribute('role', 'region');

  const body = document.createElement('div');
  body.className = 'accordion-body';

  const inner = document.createElement('div');
  inner.className = 'ms-md-4 d-flex flex-column gap-3';

  for (const rel of relations) {
    const row = document.createElement('div');
    row.className = 'd-md-flex';

    const modelName = rel.modelName
      || (rel.graphId && resolveModelName ? (resolveModelName(rel.graphId) || '') : '');
    const label = document.createElement('p');
    label.className = 'me-md-2 mb-1';
    label.innerHTML = `<strong>${rel.predicate}${modelName ? ` (${modelName})` : ''}:</strong>`;

    const value = document.createElement('div');
    const a = document.createElement('a');
    a.href = `?slug=${encodeURIComponent(rel.slug)}`;
    a.textContent = rel.name || '(untitled)';
    value.appendChild(a);

    row.appendChild(label);
    row.appendChild(value);
    inner.appendChild(row);
  }

  body.appendChild(inner);
  collapse.appendChild(body);
  item.appendChild(header);
  item.appendChild(collapse);
  container.appendChild(item);
  container.removeAttribute('hidden');
}
