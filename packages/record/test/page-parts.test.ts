// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { formatTimeElements } from '../src/page-dom';
import { setupAssetTitle, setupDemoWarning, setupLegacyRecord, setupRegistryInfo } from '../src/page-parts';

// An Alizarin-shaped record with the given nodes; values are async.
function record(nodes: Record<string, unknown>, scopes: string[] = ['public']) {
  return { meta: {}, asset: { $: { scopes }, __has: async (alias: string) => alias in nodes, ...nodes } } as any;
}

describe('the record page parts', () => {
  beforeEach(() => {
    document.body.innerHTML = [
      '<h1 id="asset-title" hidden></h1><h4 id="asset-model-name"></h4>',
      '<div id="dfc-registry"></div><div id="demo-warning" hidden></div>',
      '<div id="legacy-record-container"><pre id="legacy-record"></pre></div>',
      '<time datetime="2024-03-05T00:00:00Z">2024-03-05</time>',
    ].join('');
  });

  it('titles the page and names the model with its id, linking to the graph only in the full view', () => {
    setupAssetTitle('Castle', 'Place', 'r1', 'g1', true);
    expect(document.getElementById('asset-title')!.hidden).toBe(false);
    expect(document.getElementById('asset-title')!.innerText).toBe('Castle');
    const model = document.getElementById('asset-model-name')!;
    expect(model.textContent).toBe('Placer1');
    expect(model.querySelector('.asset-model-resource-id')!.textContent).toBe('r1');
    expect(model.querySelector('a')).toBeNull();
    setupAssetTitle('Castle', 'Place', 'r1', 'g1', false);
    expect(model.querySelector('a.asset-model-graph-link')!.getAttribute('href')).toBe('../graph/?graphId=g1');
  });

  it('lists the registries as text, so a name cannot add markup', async () => {
    const membership = (name: string) => ({ record_or_registry: Promise.resolve({ getName: async () => name }) });
    await setupRegistryInfo(record({ record_and_registry_membership: Promise.resolve([membership('Scheduled'), membership('<b>Listed</b>')]) }));
    const items = [...document.querySelectorAll('#dfc-registry li')].map((li) => li.textContent);
    expect(items).toEqual(['Scheduled', '<b>Listed</b>']);
    expect(document.querySelector('#dfc-registry b')).toBeNull();
  });

  it('shows the demo warning only for a record outside the public scope', () => {
    setupDemoWarning(record({}, ['public']));
    expect(document.getElementById('demo-warning')!.hidden).toBe(true);
    setupDemoWarning(record({}, ['private']));
    expect(document.getElementById('demo-warning')!.hidden).toBe(false);
  });

  it('writes each time as a local date', () => {
    formatTimeElements();
    expect(document.querySelector('time')!.textContent).toBe(new Date('2024-03-05T00:00:00Z').toLocaleDateString());
  });

  it('shows the legacy record in the full view, parsing each JSON block', async () => {
    const legacy = await setupLegacyRecord(record({ _legacy_record: Promise.resolve(JSON.stringify({ a: '{"b":1}', c: 'plain' })) }), false);
    expect(legacy).toEqual([{ a: { b: 1 }, c: 'plain' }]);
    expect(JSON.parse(document.getElementById('legacy-record')!.innerText)).toEqual(legacy);
  });

  it('hides the legacy record in the public view', async () => {
    expect(await setupLegacyRecord(record({ _legacy_record: Promise.resolve('{}') }), true)).toBeNull();
    expect(document.getElementById('legacy-record-container')!.classList.contains('js-hidden')).toBe(true);
  });
});
