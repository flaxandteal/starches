import { beforeEach, expect, it } from 'vitest';
import { brand } from '@starches/contracts/runtime';
import { siteInstance } from '@starches/core';
import { bind } from '@starches/components';
import { loadCard } from '../src/card-data.js';

beforeEach(() => {
  delete (globalThis as any)[Symbol.for(`${brand.slug}:instance`)];
});

it('shows markup in a swapped card title as text', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  siteInstance().provide('cardData', async () => ({ title: evil, extra: evil }));
  const card = await loadCard('h1', { get: async () => ({}) }, async (p) => p);
  const root = document.createElement('div');
  root.innerHTML = '<h3 data-field="title"></h3><p data-field="extra"></p>';
  bind(root, card);
  expect(root.querySelector('h3')!.textContent).toBe(evil);
  expect(root.querySelector('p')!.textContent).toBe(evil);
  expect(root.querySelector('img')).toBeNull();
});
