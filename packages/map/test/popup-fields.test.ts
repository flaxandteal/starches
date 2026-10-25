import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ Popup: class {} }));
const { defaultPopupFields } = await import('../src/popup.js');

const host = (cards: { get: (hash: string) => Promise<any> }) => ({
  searchQuery: async (path: string | null) => `/search${path}`,
  cards,
}) as any;

describe('defaultPopupFields', () => {
  it('reads a hash-only marker from its card', async () => {
    const cards = { get: vi.fn(async () => ({ title: 'A chapel', rawContent: 'By the quay', url: '/asset/?slug=a' })) };
    expect(await defaultPopupFields(host(cards), { hash: 'en_a' })).toEqual({
      title: 'A chapel',
      description: 'By the quay',
      url: '/search/asset/?slug=a',
    });
    expect(cards.get).toHaveBeenCalledWith('en_a');
  });

  it('does not read a card for a marker that carries its title', async () => {
    const cards = { get: vi.fn() };
    expect(await defaultPopupFields(host(cards), { hash: 'en_a', title: 'T', description: 'D', url: '/u' })).toEqual({ title: 'T', description: 'D', url: '/u' });
    expect(cards.get).not.toHaveBeenCalled();
  });
});
