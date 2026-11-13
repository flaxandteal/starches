// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/alizarin-loader.js', () => ({ renderers: {} }));
vi.mock('@alizarin/filelist', () => ({ FileItemViewModel: class {} }));
vi.mock('../src/store.js', () => ({ provideRecord: () => {} }));

import { buildNodeSkeleton, rawValues, recordRows, resolvePathIndices, type NodeRowValue } from '../src/debug-view';

const node = (alias: string) => ({ name: `${alias} name`, alias, datatype: 'string' });
const nodes = new Map(['names', 'name_value', 'name_type', 'location', 'photos', 'tags'].map((alias) => [alias, node(alias)]));

describe('buildNodeSkeleton', () => {
  it('nests every node under its parent, empty nodes included, and stops at a cycle', () => {
    const children: Record<string, string[]> = { root: ['names', 'location'], names: ['name_value', 'name_type'], location: ['names'] };
    const model = {
      getRootNode: () => ({ nodeid: 'root' }),
      getChildNodeAliases: (id: string) => children[id],
      getNodeIdFromAlias: (alias: string) => alias,
    };
    expect(buildNodeSkeleton(model)).toEqual({ names: { name_value: {}, name_type: {} }, location: { names: {} } });
  });
});

describe('recordRows', () => {
  const label = (rows: { value?: unknown }[]) => rows.map((row) => (row.value as NodeRowValue).label);

  it('turns values into rows in alias order, leaving out internal keys and unknown nodes', () => {
    const rows = recordRows({ names: { name_value: 'Harrow *Mill*', name_type: null }, __clean: 'x', unknown: 'y', location: {} }, nodes, undefined, false);
    expect(label(rows)).toEqual(['location name', 'names name']);
    const [location, names] = rows;
    expect(location.value).toMatchObject({ empty: true, path: 'location' });
    expect(location.children).toEqual([]);
    expect(location.expanded).toBe(false);
    expect(names.expanded).toBe(true);
    expect(names.children!.map((row) => row.value)).toEqual([
      { label: 'name_type name', alias: 'name_type', datatype: 'string', path: 'names.name_type', empty: true },
      { label: 'name_value name', alias: 'name_value', datatype: 'string', path: 'names.name_value', markdown: 'Harrow *Mill*' },
    ]);
  });

  it('numbers repeated tiles, nests their values, and starts a list of more than five closed', () => {
    const rows = recordRows({ names: [{ name_value: 'A' }, 'B'], photos: ['1', '2', '3', '4', '5', '6'] }, nodes, undefined, false);
    const [names, photos] = rows;
    expect(label(names.children!)).toEqual(['[ 1 / 2 ]', '[ 2 / 2 ]']);
    expect(names.children![0].value).toMatchObject({ path: 'names.0' });
    expect(label(names.children![0].children!)).toEqual(['name_value name']);
    expect(names.children![0].children![0].value).toMatchObject({ path: 'names.0.name_value', markdown: 'A' });
    expect(names.children![1]).toMatchObject({ value: { markdown: 'B', path: 'names.1' }, children: [] });
    expect(names.expanded).toBe(true);
    expect(photos.children).toHaveLength(6);
    expect(photos.expanded).toBe(false);
  });

  it('starts a repeated tile closed when a row above it starts closed, and open otherwise', () => {
    const tiles = Array.from({ length: 6 }, (_, i) => ({ name_value: `N${i}` }));
    const [names] = recordRows({ names: tiles }, nodes, undefined, false);
    expect(names.expanded).toBe(false);
    expect(names.children!.map((row) => row.expanded)).toEqual(Array(6).fill(false));
    const [location] = recordRows({ location: { names: [{ name_value: 'A' }] } }, nodes, undefined, false);
    expect(location.children![0].children![0].expanded).toBe(true);
    const [closed] = recordRows({ photos: [{ names: [{ name_value: 'A' }] }, 2, 3, 4, 5, 6] }, nodes, undefined, false);
    expect(closed.children![0].children![0].children![0].expanded).toBe(false);
  });

  it('shows a list inside a tile as one row of values', () => {
    const rows = recordRows({ names: [['x', 'y']] }, nodes, undefined, false);
    expect(rows[0].children![0].children).toEqual([{ value: { label: '', markdown: ['x', 'y'], alias: '', datatype: '', path: 'names.0' } }]);
  });

  it('adds the empty nodes from the skeleton only when showing all', () => {
    const skeleton = { names: { name_value: {}, name_type: {} }, location: {}, __meta: {} };
    expect(label(recordRows({ names: { name_value: 'A' } }, nodes, skeleton, false))).toEqual(['names name']);
    const rows = recordRows({ names: { name_value: 'A' } }, nodes, skeleton, true);
    expect(label(rows)).toEqual(['location name', 'names name']);
    expect(label(rows[1].children!)).toEqual(['name_type name', 'name_value name']);
    const emptyWithChildren = recordRows({}, nodes, skeleton, true)[1];
    expect(emptyWithChildren.value).toMatchObject({ empty: false });
    expect(emptyWithChildren.expanded).toBe(false);
    expect(label(emptyWithChildren.children!)).toEqual(['name_type name', 'name_value name']);
  });
});

describe('the Raw values', () => {
  const tile = (tileId: string, sortorder: number | undefined, data: unknown) => ({ tileId, sortorder, tileData: data });
  const wrapper = {
    getValuesAtPath: vi.fn((path: string, tileId?: string) => ({
      getAllValues: () => (path === 'names' && !tileId ? [tile('t2', 2, {}), tile('t1', 1, {}), tile('t3', undefined, {})] : [tile(tileId ?? 'all', 0, new Map([['name', new Map([['en', 'Mill']])]]))]),
    })),
  };

  it('finds the tile each index names, in sort order', () => {
    expect(resolvePathIndices(wrapper, 'names.1.name_value')).toEqual({ aliasPath: 'names.name_value', filterTileId: 't2' });
    expect(resolvePathIndices(wrapper, 'names.2.name_value')).toEqual({ aliasPath: 'names.name_value', filterTileId: 't3' });
    expect(resolvePathIndices(wrapper, '.names')).toEqual({ aliasPath: '.names', filterTileId: undefined });
    expect(() => resolvePathIndices(wrapper, 'names.3')).toThrow('Index 3 out of bounds for "names" (3 tiles)');
  });

  it('shows the tile data with its maps as objects, or the error', () => {
    const asset = { asset: { $: { wasmWrapper: wrapper } } } as any;
    expect(JSON.parse(rawValues(asset, 'names.0.name_value'))).toEqual([{ name: { en: 'Mill' } }]);
    expect(wrapper.getValuesAtPath).toHaveBeenLastCalledWith('names.name_value', 't1');
    expect(rawValues(asset, 'names.9')).toBe('Error: Index 9 out of bounds for "names" (3 tiles)');
    expect(rawValues({ asset: {} } as any, 'names')).toBe('null');
  });
});
