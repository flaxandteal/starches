import { describe, it, expect, vi } from 'vitest';
import { createPolygonFilter } from './polygon-filter.js';

const square = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
const pointsOf = (points: Record<string, [number, number]>) => (h: string) => points[h];
const cardsOf = (locations: Record<string, unknown>) => ({ get: vi.fn(async (hash: string) => ({ location: locations[hash] })) });

describe('filterByPolygon', () => {
  it('reads points from the index without reading cards, dropping outside points and keeping order', async () => {
    const cards = cardsOf({});
    const out = await createPolygonFilter(cards)([{ id: 'a' }, { id: 'b' }, { id: 'c' }], square, pointsOf({ a: [5, 5], b: [50, 50], c: [1, 1] }));
    expect(out.map(r => r.id)).toEqual(['a', 'c']);
    expect(cards.get).not.toHaveBeenCalled();
  });

  it('treats a hole as outside', async () => {
    const holed = { type: 'Polygon', coordinates: [square.coordinates[0], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] };
    const out = await createPolygonFilter(cardsOf({}))([{ id: 'a' }, { id: 'b' }], holed, pointsOf({ a: [5, 5], b: [2, 2] }));
    expect(out.map(r => r.id)).toEqual(['b']);
  });

  it('falls back to the card for a hash the index lacks', async () => {
    const cards = cardsOf({ m: '[2,2]', n: '[20,20]' });
    const miss = { id: 'm' };
    const out = await createPolygonFilter(cards)([miss, { id: 'n' }], square, pointsOf({}));
    expect(out).toEqual([miss]);
    expect(cards.get).toHaveBeenCalledTimes(2);
  });

  it('drops a result whose card is missing or has no location', async () => {
    const cards = { get: vi.fn(async (hash: string) => { if (hash === 'x') throw new Error('404'); return {}; }) };
    expect(await createPolygonFilter(cards)([{ id: 'x' }, { id: 'y' }], square, pointsOf({}))).toEqual([]);
    expect(cards.get).toHaveBeenCalledTimes(2);
  });
});
