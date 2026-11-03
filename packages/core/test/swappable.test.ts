import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreApi } from '@starches/contracts/runtime';
import { callSwappable } from '../src/swappable.js';
import { siteInstance } from '../src/create-instance.js';

// A fresh site instance per test; the page's one instance is module state.
const fresh = vi.hoisted(() => ({ instance: undefined as CoreApi | undefined }));
vi.mock(import('@starches/core/create-instance.js'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, siteInstance: () => (fresh.instance ??= actual.createSiteInstance()) };
});

const fallback = vi.fn(async (n: number) => ({ n, from: 'default' }));

beforeEach(() => {
  fresh.instance = undefined;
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
