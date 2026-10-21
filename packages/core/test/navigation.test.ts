import { describe, expect, it } from 'vitest';
import type { AssetRef, ResourceId } from '@starches/contracts/runtime';
import { neighbours } from '../src/navigation.js';

const ref = (id: string | null, slug: string): AssetRef => ({ id: id as ResourceId | null, slug });
const list = [ref('id-a', 'alpha'), ref('id-b', 'beta'), ref('id-c', 'gamma')];

describe('neighbours', () => {
  it('first has no prev', () => {
    expect(neighbours(list, list[0])).toEqual({ prev: null, next: list[1], position: 1, total: 3 });
  });

  it('middle has both', () => {
    expect(neighbours(list, list[1])).toEqual({ prev: list[0], next: list[2], position: 2, total: 3 });
  });

  it('last has no next', () => {
    expect(neighbours(list, list[2])).toEqual({ prev: list[1], next: null, position: 3, total: 3 });
  });

  it('missing gives nulls only', () => {
    expect(neighbours(list, ref('zzz', 'nowhere'))).toEqual({ prev: null, next: null });
  });

  it('empty list gives nulls only', () => {
    expect(neighbours([], list[0])).toEqual({ prev: null, next: null });
  });

  it('id beats a different slug', () => {
    const found = neighbours(list, ref('id-b', 'alpha'));
    expect(found.position).toBe(2);
  });

  it('matches an exact slug when the current id is null', () => {
    expect(neighbours(list, ref(null, 'gamma')).position).toBe(3);
  });

  it('exact slug beats a substring match', () => {
    const items = [ref(null, 'fort-north'), ref(null, 'fort')];
    expect(neighbours(items, ref(null, 'fort')).position).toBe(2);
  });

  it('falls back to a slug substring', () => {
    expect(neighbours(list, ref(null, 'gamma-extra')).position).toBe(3);
    expect(neighbours([ref(null, 'alpha-long')], ref(null, 'alpha')).position).toBe(1);
  });

  it('does not substring-match ids', () => {
    const items = [ref('abcdef', 'one')];
    expect(neighbours(items, ref('abc', 'two'))).toEqual({ prev: null, next: null });
  });
});
