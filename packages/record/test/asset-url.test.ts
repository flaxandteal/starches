import { describe, expect, it } from 'vitest';
import { withFullParam } from '../src/asset-url';

describe('withFullParam', () => {
  it('keeps the search params and sets full', () => {
    const out = withFullParam('http://x.test/asset/?slug=a&searchTerm=castle&full=false', true);
    const params = new URLSearchParams(out.split('?')[1]);
    expect(out.startsWith('/asset/?')).toBe(true);
    expect(params.get('searchTerm')).toBe('castle');
    expect(params.get('slug')).toBe('a');
    expect(params.get('full')).toBe('true');
  });

  it('adds full when absent', () => {
    expect(withFullParam('http://x.test/a/?searchTerm=x', false)).toBe('/a/?searchTerm=x&full=false');
  });
});
