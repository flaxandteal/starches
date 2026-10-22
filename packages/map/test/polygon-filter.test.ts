import { describe, it, expect, vi } from 'vitest';
import { filterByPolygon } from '../src/polygon-filter.js';

const square = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
const located = (id: string, loc: number[]) => ({ id, data: vi.fn(async () => ({ meta: { location: JSON.stringify(loc) } })) });
const pointsOf = (points: Record<string, [number, number]>) => (h: string) => points[h];

describe('filterByPolygon', () => {
  it('reads points from the index without calling data(), dropping outside points and keeping order', async () => {
    const rs = [located('a', [5, 5]), located('b', [50, 50]), located('c', [1, 1])];
    const out = await filterByPolygon(rs, square, pointsOf({ a: [5, 5], b: [50, 50], c: [1, 1] }));
    expect(out.map(r => r.id)).toEqual(['a', 'c']);
    for (const r of rs) expect(r.data).not.toHaveBeenCalled();
  });

  it('falls back to data() for a hash the index lacks', async () => {
    const miss = located('m', [2, 2]);
    const far = located('n', [20, 20]);
    const out = await filterByPolygon([miss, far], square, pointsOf({}));
    expect(out).toEqual([miss]);
    expect(miss.data).toHaveBeenCalledTimes(1);
  });

  it('drops a result whose data() throws or has no location', async () => {
    const bad = { id: 'x', data: vi.fn(async () => { throw new Error('404'); }) };
    const none = { id: 'y', data: vi.fn(async () => ({ meta: {} })) };
    expect(await filterByPolygon([bad, none], square, pointsOf({}))).toEqual([]);
    expect(bad.data).toHaveBeenCalled();
  });
});

