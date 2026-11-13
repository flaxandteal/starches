// @vitest-environment jsdom
import { brand } from '@starches/contracts/runtime';
import { createSiteInstance } from '@starches/core';
import type { Treegrid } from '@starches/components';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const instance = createSiteInstance();
const page = vi.hoisted(() => ({ gm: undefined as unknown, config: {} as Record<string, unknown> }));

vi.mock('../src/alizarin-loader.js', () => ({ client: {}, graphManager: {}, staticStore: {}, RDM: {}, viewModels: {}, wasmReady: Promise.resolve(), staticTypes: {} }));
vi.mock('alizarin', () => ({}));
vi.mock('@starches/core/alizarin', () => ({ createRecords: () => ({ init: async () => page.gm }) }));
vi.mock('@starches/core/page', () => ({
  debug: () => {},
  debugError: () => {},
  definitionsClient: () => ({}),
  loadManifest: async () => ({}),
  getConfig: async () => page.config,
  getSiteInstance: () => instance,
}));

const { renderGraph } = await import('../src/graph-page');

const attack = '<img src=x onerror="window.__xss = 1">';

// A NodeViewModel: the root, with names (a collector of a nodegroup with cardinality n) holding name_value.
function nodeVM(nodeid: string, alias: string, children: Record<string, ReturnType<typeof nodeVM>> = {}, nodegroup_id: string | null = null) {
  const node = { nodeid, alias, name: `${alias} name`, datatype: alias === 'place' ? 'semantic' : 'string', nodegroup_id };
  return {
    __parentPseudo: { node, childNodes: new Map(Object.keys(children).map((key) => [key, {}])) },
    __get: async (key: string) => children[key],
  };
}
const root = nodeVM('root', 'place', {
  names: nodeVM('ng', 'names', { name_value: nodeVM('nv', 'name_value', {}, 'ng') }, 'ng'),
  description: nodeVM('d', 'description', {}, 'd'),
});
const wrapper = {
  graph: { nodes: [1, 2, 3, 4], nodegroups: [1, 2], cards: [{ cardid: 'c', name: 'Names', nodegroup_id: 'ng', sortorder: 0 }], cards_x_nodes_x_widgets: [{ card_id: 'c', node_id: 'nv', label: 'Name' }], edges: [] },
  getRoot: () => root,
  getNodegroupObjects: () => new Map([['ng', { cardinality: 'n' }], ['d', { cardinality: '1' }]]),
  getNodeObjects: () => new Map([['ng', { nodeid: 'ng', alias: 'names', nodegroup_id: 'ng' }], ['nv', { nodeid: 'nv', alias: 'name_value', nodegroup_id: 'ng' }]]),
};
const wkrm = (graphId: string, name: string, modelClassName: string) => ({ graphId, modelClassName, meta: { name } });
const gm = { wkrms: new Map([['Place', wkrm('g-place', 'Place', 'Place')], ['Agent', wkrm('g-agent', 'Agent', 'Agent')]]), get: async () => wrapper };

const grid = () => document.querySelector<Treegrid>(`#tree-container > ${brand.elementPrefix}-treegrid`)!;
const labels = (rows: any[]): unknown[] => rows.flatMap((row) => [row.cells[0].text ?? row.cells[0], ...labels(row.children ?? [])]);

beforeEach(() => {
  document.body.innerHTML = `
    <div id="graph-name"></div>
    <select id="graph-selector"></select>
    <div id="wkrm-info"></div>
    <div class="graph-view-toggle" hidden><button data-graph-view="nodes" aria-pressed="true"></button><button data-graph-view="cards" aria-pressed="false"></button></div>
    <div id="tree-container"></div>
    <section class="graph-resource-search" hidden><button id="search-model-resources"></button><div id="model-resources-results"></div></section>`;
});

describe('graph detail', () => {
  it('shows a graph id from the URL as text when no graph matches', async () => {
    await renderGraph({ wkrms: new Map() } as any, attack);
    const container = document.getElementById('tree-container')!;
    expect(container.textContent).toBe(`Graph not found: ${attack}`);
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the graph name and description as text in the summary', async () => {
    const wkrm = { graphId: 'g1', modelClassName: 'Heritage', meta: { name: attack, description: attack } };
    const gm = { wkrms: new Map([['Heritage', wkrm]]), get: async () => ({ graph: { nodes: [1, 2] }, getRoot: () => null }) };
    await renderGraph(gm as any, 'g1');
    const info = document.getElementById('wkrm-info')!;
    expect([...info.querySelectorAll('p')].map((p) => p.textContent)).toEqual([`Name: ${attack}`, 'Class: Heritage', attack]);
    expect(info.querySelector('dd')?.textContent).toBe('2');
    expect(info.querySelector('img')).toBeNull();
  });

  it('draws the node tree in the treegrid, with cardinality only on a collector', async () => {
    await renderGraph(gm as any, 'g-place');
    const { data, label } = grid();
    expect(label).toBe('Place node structure');
    expect(data!.columns.map((column) => column.label)).toEqual(['Node', 'Alias', 'Datatype', 'Cardinality']);
    expect(labels(data!.rows)).toEqual(['place name', 'description name', 'names name', 'name_value name']);
    const [, names] = data!.rows[0].children!;
    expect(names.cells).toEqual([{ text: 'names name', title: 'ng' }, { text: 'names', pill: true }, 'string', 'multiple']);
    expect(names.children![0].cells![3]).toBe('');
    expect(document.querySelector('.graph-view-toggle')!.hasAttribute('hidden')).toBe(false);
    expect([...document.querySelectorAll('#wkrm-info dt')].map((dt) => dt.textContent)).toEqual(['Nodes', 'Node Groups', 'Cards', 'Edges']);
  });

  it('asks for a graph when none is chosen', async () => {
    await renderGraph(gm as any, null);
    expect(document.getElementById('tree-container')!.textContent).toBe('Choose a resource model above to view its structure.');
    expect(document.querySelector('.graph-view-toggle')!.hasAttribute('hidden')).toBe(true);
  });
});

describe('the graph page', () => {
  it('lists the graphs, follows the selector and switches to the card tree', async () => {
    page.gm = gm;
    history.replaceState({}, '', '?graphId=g-place');
    window.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.waitFor(() => expect(grid()).not.toBeNull());
    const selector = document.querySelector<HTMLSelectElement>('#graph-selector')!;
    expect([...selector.options].map((option) => [option.textContent, option.selected])).toEqual([['Select a graph…', false], ['Agent', false], ['Place', true]]);

    document.querySelector<HTMLButtonElement>('[data-graph-view="cards"]')!.click();
    expect(grid().label).toBe('Place card structure');
    expect(labels(grid().data!.rows)).toEqual(['Names', 'Name']);
    expect(document.querySelector('[data-graph-view="cards"]')!.getAttribute('aria-pressed')).toBe('true');

    selector.value = 'g-agent';
    selector.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(location.search).toBe('?graphId=g-agent'));
    await vi.waitFor(() => expect(grid().label).toBe('Agent card structure'));
    expect(document.querySelector('.graph-resource-search')!.hasAttribute('hidden')).toBe(true);
  });

  it('lists the resources of the model, page by page, when the site has relations', async () => {
    const pages = [[{ name: 'Mill', slug: 'mill one' }], [{ name: '', slug: 'barn' }]];
    const search = { totalResources: 2, hasMore: true, loadNext: vi.fn(async () => { const next = pages.shift()!; search.hasMore = pages.length > 0; return next; }) };
    instance.provide('relations', { modelResources: vi.fn(async () => search) });
    page.config = { relations: { wasmModule: 'w' } };
    history.replaceState({}, '', '?graphId=g-place');
    window.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.waitFor(() => expect(document.querySelector('.graph-resource-search')!.hasAttribute('hidden')).toBe(false));

    document.getElementById('search-model-resources')!.click();
    const results = document.getElementById('model-resources-results')!;
    await vi.waitFor(() => expect(results.querySelector('.model-resources-status')?.textContent).toBe('Showing 1 of 2'));
    const resources = () => results.querySelector<Treegrid>(`${brand.elementPrefix}-treegrid`)!.data!.rows.map((row) => row.cells![0]);
    expect(resources()).toEqual([{ text: 'Mill', href: '../asset/?slug=mill%20one&full=true' }]);

    results.querySelector<HTMLButtonElement>('#model-resources-more')!.click();
    await vi.waitFor(() => expect(results.querySelector('.model-resources-status')?.textContent).toBe('Showing 2 of 2'));
    expect(resources()).toEqual([{ text: 'Mill', href: '../asset/?slug=mill%20one&full=true' }, { text: '(untitled)', href: '../asset/?slug=barn&full=true' }]);
    expect(results.querySelector('#model-resources-more')).toBeNull();
  });
});
