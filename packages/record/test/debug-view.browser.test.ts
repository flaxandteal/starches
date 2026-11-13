import { brand } from '@starches/contracts/runtime';
import { createSiteInstance } from '@starches/core';
import type { Treegrid } from '@starches/components';
import { userEvent } from '@vitest/browser/context';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rendered = {
  names: [{ name_value: '[map](#show-geojson-0)' }, { name_value: '**Second**' }],
  location: { geometry: null },
};
const skeleton: Record<string, string[]> = { root: ['names', 'location', 'photos'], location: ['geometry'], photos: [] };
const instance = createSiteInstance();
const provideRecord = vi.fn();

vi.mock('../src/alizarin-loader.js', () => ({
  renderers: {
    MarkdownRenderer: class {
      constructor(private options: { geojsonToUrl: (g: unknown) => Promise<string> }) {}
      async render() {
        await this.options.geojsonToUrl({ forJson: async () => ({ type: 'Point', coordinates: [0, 0] }) });
        return rendered;
      }
    },
  },
}));
vi.mock('@alizarin/filelist', () => ({ FileItemViewModel: class {} }));
vi.mock('../src/store.js', () => ({ provideRecord: (...args: unknown[]) => provideRecord(...args) }));
vi.mock('@starches/core/page', () => ({ getSiteInstance: () => instance }));

const { renderAssetForDebug } = await import('../src/debug-view');

const nodes = new Map(['names', 'name_value', 'location', 'geometry', 'photos'].map((alias) => [alias, { name: `${alias} name`, alias, datatype: 'string' }]));
const wasmWrapper = { getValuesAtPath: () => ({ getAllValues: () => [{ tileId: 't1', sortorder: 0, tileData: new Map([['v', 1]]) }] }) };
const asset = {
  asset: {
    $: { wasmWrapper },
    __: {
      wkrm: { graphId: 'g1' },
      getNodeObjectsByAlias: () => nodes,
      getRootNode: () => ({ nodeid: 'root' }),
      getChildNodeAliases: (id: string) => skeleton[id] ?? [],
      getNodeIdFromAlias: (alias: string) => alias,
    },
  },
} as any;

async function fullView(): Promise<Treegrid> {
  await renderAssetForDebug(asset);
  const grid = document.querySelector<Treegrid>(`${brand.elementPrefix}-treegrid`)!;
  await grid.updateComplete;
  return grid;
}

const shownRows = (grid: Treegrid) =>
  [...grid.shadowRoot!.querySelectorAll('tbody tr:not([hidden])')].map((tr) => [...tr.querySelectorAll('td')].slice(0, 2).map((td) => td.textContent!.trim()).join(' | ').trim());

beforeEach(() => {
  document.body.innerHTML = '<div id="asset"></div>';
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('the full view', () => {
  it('shows every value in the treegrid, with markdown drawn, and links to the model list', async () => {
    const grid = await fullView();
    expect(shownRows(grid)).toEqual(['location name |', 'geometry name | (empty)', 'names name |', '[ 1 / 2 ] |', 'name_value name | map', '[ 2 / 2 ] |', 'name_value name | Second']);
    expect(grid.shadowRoot!.querySelector('strong')?.textContent).toBe('Second');
    expect(document.querySelector('#asset > div > a')?.getAttribute('href')).toBe('../asset-list/?model=g1');
    expect(provideRecord).toHaveBeenCalledWith(asset, expect.objectContaining({ markdown: rendered, nodes, publicView: false, map: true }));
  });

  it('adds the empty nodes, and takes them away again', async () => {
    const grid = await fullView();
    const button = document.querySelector<HTMLButtonElement>('#toggle-empty-nodes')!;
    expect(button.textContent).toBe('Show all nodes');
    await userEvent.click(button);
    await grid.updateComplete;
    expect(button.textContent).toBe('Hide empty nodes');
    expect(shownRows(grid)).toContain('photos name | (empty)');
    await userEvent.click(button);
    await grid.updateComplete;
    expect(shownRows(grid)).not.toContain('photos name | (empty)');
    expect(shownRows(grid)).toHaveLength(7);
  });

  it('opens every row, and puts them back', async () => {
    rendered.names.push(...['c', 'd', 'e', 'f'].map((name_value) => ({ name_value })));
    try {
      const grid = await fullView();
      expect(shownRows(grid)).toHaveLength(3);
      const button = document.querySelector<HTMLButtonElement>('#toggle-expand-all')!;
      await userEvent.click(button);
      await grid.updateComplete;
      expect(button.textContent).toBe('Collapse nodes');
      expect(shownRows(grid)).toHaveLength(15);
      await userEvent.click(button);
      await grid.updateComplete;
      expect(button.textContent).toBe('Expand all nodes');
      expect(shownRows(grid)).toHaveLength(3);
    } finally {
      rendered.names.splice(2);
    }
  });

  it('shows a row\'s tile data in the Raw dialog, leaving the tree as it was, and returns focus when it closes', async () => {
    const grid = await fullView();
    await userEvent.dblClick(grid.shadowRoot!.querySelectorAll('tbody tr')[2]);
    expect(shownRows(grid)).toHaveLength(3);
    const raw = grid.shadowRoot!.querySelectorAll<HTMLButtonElement>('.raw-link')[2];
    await userEvent.click(raw);
    const dialog = document.querySelector<HTMLDialogElement>('#raw-modal')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('h2')?.textContent).toBe('names');
    expect(JSON.parse(dialog.querySelector('pre')!.textContent!)).toEqual([{ v: 1 }]);
    await grid.updateComplete;
    expect(shownRows(grid)).toHaveLength(3);
    await userEvent.click(dialog.querySelector('#raw-modal-close')!);
    expect(dialog.open).toBe(false);
    expect(grid.shadowRoot!.activeElement).toBe(raw);
  });

  it('opens a geometry link in the record map\'s preview', async () => {
    const preview = vi.fn();
    instance.provide('geojsonPreview', preview);
    const grid = await fullView();
    await userEvent.click(grid.shadowRoot!.querySelector('a[href^="#show-geojson-"]')!);
    await vi.waitFor(() => expect(preview).toHaveBeenCalledWith({ type: 'Point', coordinates: [0, 0] }));
  });
});
