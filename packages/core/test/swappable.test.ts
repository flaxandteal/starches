import { beforeEach, describe, expect, it, vi } from 'vitest';
import { brand } from '@starches/contracts/runtime';
import { callSwappable } from '../src/swappable.js';
import { siteInstance } from '../src/create-instance.js';

const fallback = vi.fn(async (n: number) => ({ n, from: 'default' }));

beforeEach(() => {
  delete (globalThis as any)[Symbol.for(`${brand.slug}:instance`)];
  fallback.mockClear();
});

describe('callSwappable', () => {
  it('uses the default when the site provided nothing, without waiting', async () => {
    expect(await callSwappable('point', fallback, 1)).toEqual({ n: 1, from: 'default' });
  });

  it('calls the site function with the same arguments', async () => {
    siteInstance().provide('point', async (n: number) => ({ ...(await fallback(n)), extra: 'x' }));
    expect(await callSwappable('point', fallback, 2)).toEqual({ n: 2, from: 'default', extra: 'x' });
  });

  it('returns a markup-looking string as the string it is', async () => {
    siteInstance().provide('point', async () => ({ title: '<img src=x onerror=alert(1)>' }));
    expect(await callSwappable('point', fallback, 3)).toEqual({ title: '<img src=x onerror=alert(1)>' });
  });

  it('falls back and emits error when the site function throws', async () => {
    const site = siteInstance();
    const errors: Error[] = [];
    site.on('error', (e) => errors.push(e));
    site.provide('point', async () => { throw new Error('boom'); });
    expect(await callSwappable('point', fallback, 4)).toEqual({ n: 4, from: 'default' });
    expect(errors.map((e) => e.message)).toEqual(['boom']);
  });
});
