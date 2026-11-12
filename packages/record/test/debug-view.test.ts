// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/alizarin-loader.js', () => ({ renderers: {} }));
vi.mock('../src/w3c-treegrid.js', () => ({}));
vi.mock('@alizarin/filelist', () => ({ FileItemViewModel: class {} }));
vi.mock('../src/store.js', () => ({ provideRecord: () => {} }));

import { buildNodeSkeleton } from '../src/debug-view';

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
