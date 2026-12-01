import { brand } from '@starches/contracts/runtime';
import { html, nothing, render } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import type { Asset } from './store.js';

/** Sets the page header's heading and shows it; a theme that overrides the partial with a plain `h1` gets the text instead. */
function setHeading(el: HTMLElement, heading: string): void {
  if ('heading' in el) el.heading = heading;
  else el.innerText = heading;
  el.hidden = false;
}

export function setupAssetTitle(title: string, modelName?: string, resourceId?: string, graphId?: string, publicView: boolean = true): void {
  const titleEl = document.getElementById("asset-title");
  if (titleEl) setHeading(titleEl, title);
  const modelEl = document.getElementById("asset-model-name");
  if (modelEl && modelName) {
    // In the full (non-public) view, link to the resource model's graph structure.
    render(html`${modelName}${resourceId ? html`<span class="asset-model-resource-id">${resourceId}</span>` : nothing}${!publicView && graphId ? html`<a class="asset-model-graph-link" href=${`../graph/?graphId=${graphId}`}>View resource model</a>` : nothing}`, modelEl);
  }
}

const noticeTag = unsafeStatic(`${brand.elementPrefix}-notice`);

/** Titles the page "Record not found" with a notice, for a slug whose record was never built or has since been removed. */
export function showRecordNotFound(): void {
  const titleEl = document.getElementById("asset-title");
  if (titleEl) setHeading(titleEl, 'Record not found');
  const assetEl = document.getElementById("asset");
  if (assetEl) render(staticHtml`<${noticeTag} message="No record matches this link. It may have been removed or renamed."></${noticeTag}>`, assetEl);
}

export async function setupRegistryInfo(asset: Asset): Promise<void> {
  const dfcRegistryElement = document.getElementById('dfc-registry');
  if (!dfcRegistryElement) return;

  if (await asset.asset.__has('record_and_registry_membership')) {
    const memberships = await asset.asset.record_and_registry_membership;
    if (memberships) {
      const names = await Promise.all(
        memberships.map(async (membership: any) => {
          const registry = await membership.record_or_registry;
          return registry.getName();
        })
      );
      render(html`<ul>${names.map((name) => html`<li>${name}</li>`)}</ul>`, dfcRegistryElement);
    }
  }
}

export async function setupLegacyRecord(asset: Asset, publicView: boolean): Promise<any[] | null> {
  if (publicView || !(await asset.asset.__has('_legacy_record'))) {
    const container = document.getElementById("legacy-record-container");
    if (container) container.classList.add('js-hidden');
    return null;
  }

  let legacyData = await asset.asset._legacy_record;
  if (legacyData === false) {
    const container = document.getElementById("legacy-record-container");
    if (container) container.classList.add('js-hidden');
    return null;
  }

  if (!Array.isArray(legacyData)) {
    legacyData = [legacyData];
  }

  const legacyRecord: any[] = [];
  for (const record of legacyData) {
    const dataString = await record;
    const parsed = JSON.parse(dataString);
    legacyRecord.push(
      Object.fromEntries(
        Object.entries(parsed).map(([key, block]) => {
          try {
            return [key, JSON.parse(block as string)];
          } catch {
            return [key, block];
          }
        })
      )
    );
  }

  const legacyEl = document.getElementById("legacy-record");
  if (legacyEl) {
    legacyEl.innerText = JSON.stringify(legacyRecord, null, 2);
  }

  return legacyRecord;
}

export function setupDemoWarning(asset: Asset): void {
  const warningEl = document.getElementById("demo-warning");
  if (!warningEl) return;

  const isPublicScope = Array.isArray(asset.asset.$.scopes) && asset.asset.$.scopes.includes('public');
  if (isPublicScope) {
    warningEl.setAttribute('hidden', '');
  } else {
    warningEl.removeAttribute('hidden');
  }
}

export function formatTimeElements(): void {
  document.querySelectorAll<HTMLTimeElement>('time').forEach(elt => {
    const date = new Date(elt.dateTime);
    elt.textContent = date.toLocaleDateString();
  });
}
