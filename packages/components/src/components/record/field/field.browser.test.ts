import { brand, type CoreApi } from '@starches/contracts';
import { siteInstance } from '@starches/core';
import type { RenderedGroup, Value } from '@starches/templates/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './field.js';
import '../nodegroup/nodegroup.js';
import type { Field } from './field.js';
import type { Nodegroup } from '../nodegroup/nodegroup.js';

// A fresh site instance per test; the page's one instance is module state.
const fresh = vi.hoisted(() => ({ instance: undefined as CoreApi | undefined }));
// By file path: core's own callSwappable reads the instance from this module, which no door can reach.
vi.mock('/packages/core/src/create-instance.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@starches/core')>();
  return { ...actual, siteInstance: () => (fresh.instance ??= actual.createSiteInstance()) };
});

const street: Value = { text: '5 Quill Lane', kind: 'text', handler: 'tidy', tile: { street: '5 Quill Lane', suburb: 'Tarnside' } };

function groupOf(value: Value): RenderedGroup {
  return { type: 'group', title: 'Address', rows: [[{ type: 'field', label: 'Street', values: [value] }]] };
}

async function mountGroup(value: Value): Promise<Nodegroup> {
  const el = document.createElement(`${brand.elementPrefix}-nodegroup`);
  el.data = groupOf(value);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const shown = (el: HTMLElement) => el.shadowRoot!.querySelector('dd')!.textContent;

function errors(): Error[] {
  const seen: Error[] = [];
  siteInstance().on('error', (error) => seen.push(error));
  return seen;
}

afterEach(() => {
  document.body.replaceChildren();
  fresh.instance = undefined;
  delete (window as unknown as { hacked?: number }).hacked;
});

describe('site value handlers', () => {
  it('shows what the provided handler returns, given the value and its tile', async () => {
    siteInstance().provide('format:tidy', async (text: string, tile: Record<string, string>) => `${text}, ${tile.suburb}`);
    const el = await mountGroup(street);
    await vi.waitFor(() => expect(shown(el)).toBe('5 Quill Lane, Tarnside'));
  });

  it('shows the raw value and emits error when the site provides no handler', async () => {
    const seen = errors();
    const el = await mountGroup(street);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0].message).toContain('format:tidy');
    expect(shown(el)).toBe('5 Quill Lane');
  });

  it('shows the raw value and emits error when the handler throws', async () => {
    const seen = errors();
    siteInstance().provide('format:tidy', async () => {
      throw new Error('broken handler');
    });
    const el = await mountGroup(street);
    await vi.waitFor(() => expect(seen.map((error) => error.message)).toEqual(['broken handler']));
    expect(shown(el)).toBe('5 Quill Lane');
  });

  it('renders HTML from a handler as text', async () => {
    const html = '<img src=x onerror="window.hacked=1">';
    siteInstance().provide('format:tidy', async () => html);
    const el = await mountGroup(street);
    await vi.waitFor(() => expect(shown(el)).toBe(html));
    expect(el.shadowRoot!.querySelector('img')).toBeNull();
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
  });

  it.each(['field', 'nodegroup'])('a %s given new data before its handler returns keeps the new data', async (name) => {
    let finish!: (text: string) => void;
    siteInstance().provide('format:tidy', () => new Promise<string>((resolve) => (finish = resolve)));
    const el = document.createElement(`${brand.elementPrefix}-${name}`) as HTMLElement & { data: unknown; updateComplete: Promise<boolean> };
    const plain: Value = { text: '7 Mill Road', kind: 'text' };
    el.data = name === 'field' ? { type: 'field', label: 'Street', values: [street] } : groupOf(street);
    document.body.append(el);
    await el.updateComplete;
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    el.data = name === 'field' ? { type: 'field', label: 'Street', values: [plain] } : groupOf(plain);
    await el.updateComplete;
    finish('5 QUILL LANE');
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(shown(el)).toBe('7 Mill Road');
  });

  it('formats the values of a field element too', async () => {
    siteInstance().provide('format:tidy', async (text: string) => text.toUpperCase());
    const el = document.createElement(`${brand.elementPrefix}-field`) as Field;
    el.data = { type: 'field', label: 'Street', values: [street] };
    document.body.append(el);
    await vi.waitFor(() => expect(shown(el)).toBe('5 QUILL LANE'));
  });
});
