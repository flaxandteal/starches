import { brand } from '@starches/contracts';
import type { RenderedPage } from '@starches/templates/runtime/render-plan.js';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/section.js';
import type { Section } from '../src/section.js';
import { expectNoAxeViolations } from './axe.js';

const page: RenderedPage = {
  title: [],
  intro: [],
  sections: [
    {
      title: 'Overview',
      blocks: [
        {
          type: 'group',
          title: 'Identity',
          icon: 'fa-landmark',
          rows: [
            [
              { type: 'field', label: 'Name', values: [{ text: 'Old Mill', kind: 'text' }] },
              { type: 'field', label: 'Built', values: [{ text: '1850-03-01', kind: 'date' }] },
              { type: 'field', label: 'Website', values: [{ text: 'Mill site', kind: 'link', href: 'https://example.org/mill' }, { text: 'Bad', kind: 'link', href: 'javascript:alert(1)' }] },
            ],
            [
              { type: 'text', values: [{ text: 'A restored mill.', kind: 'text' }] },
              { type: 'field', label: 'Notes', values: [{ text: 'Safe **bold**<script>window.hacked=1</script><img src=x alt="" onerror="window.hacked=1">', kind: 'markdown' }] },
            ],
          ],
        },
        { type: 'group', title: 'Empty', rows: [] },
        { type: 'html', line: 1, html: '<p>Block <b>html</b></p><img src=x alt="" onerror="window.hacked=1">' },
      ],
    },
    { title: 'History', blocks: [{ type: 'group', title: 'Dates', rows: [[{ type: 'field', label: 'Opened', values: [{ text: '1900', kind: 'text' }] }]] }] },
  ],
};

async function mount(): Promise<HTMLElement[]> {
  const els: Section[] = page.sections.map((data) => {
    const el = document.createElement(`${brand.elementPrefix}-section`) as Section;
    el.data = data;
    document.body.append(el);
    return el;
  });
  await Promise.all(els.map((el) => el.updateComplete));
  // Groups are children of the sections' shadow roots, so wait for them too.
  await Promise.all(els.flatMap((el) => [...el.shadowRoot!.querySelectorAll<Section>(`${brand.elementPrefix}-nodegroup`)].map((g) => g.updateComplete)));
  return els;
}

function groups(section: HTMLElement): HTMLElement[] {
  return [...section.shadowRoot!.querySelectorAll<HTMLElement>(`${brand.elementPrefix}-nodegroup`)];
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
  delete (window as unknown as { hacked?: number }).hacked;
});

describe('asset sections', () => {
  it('uses h2 for sections then h3 for groups, the section labelled by its h2', async () => {
    const sections = await mount();
    const levels: string[] = [];
    for (const section of sections) {
      const root = section.shadowRoot!;
      const h2 = root.querySelector('h2')!;
      expect(root.querySelector('section')!.getAttribute('aria-labelledby')).toBe(h2.id);
      levels.push(h2.tagName);
      for (const group of groups(section)) levels.push(group.shadowRoot!.querySelector('h3')!.tagName);
    }
    expect(levels).toEqual(['H2', 'H3', 'H3', 'H2', 'H3']);
  });

  it('pairs each label with its values in one dl per row', async () => {
    const [overview] = await mount();
    const [identity, empty] = groups(overview);
    const lists = [...identity.shadowRoot!.querySelectorAll('dl')];
    expect(lists).toHaveLength(2);
    const pairs = [...lists[0].querySelectorAll('dt')].map((dt) => {
      const values: string[] = [];
      for (let next = dt.nextElementSibling; next?.tagName === 'DD'; next = next.nextElementSibling) values.push(next.textContent!.trim());
      return [dt.textContent!.trim(), values];
    });
    expect(pairs).toEqual([['Name', ['Old Mill']], ['Built', ['1850-03-01']], ['Website', ['Mill site', 'Bad']]]);
    expect(identity.shadowRoot!.querySelector('p')!.textContent).toBe('A restored mill.');
    expect(empty.shadowRoot!.querySelector('h3')!.textContent).toContain('Empty');
    expect(empty.shadowRoot!.querySelectorAll('dl')).toHaveLength(0);
    expect(identity.shadowRoot!.querySelector('h3 [aria-hidden="true"]')!.className).toContain('fa-landmark');
  });

  it('renders dates as time and links only for safe addresses', async () => {
    const [overview] = await mount();
    const root = groups(overview)[0].shadowRoot!;
    expect(root.querySelector('time')!.getAttribute('datetime')).toBe('1850-03-01');
    const links = [...root.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.org/mill']);
  });

  it('keeps script and onerror out of markdown values and html blocks', async () => {
    const [overview] = await mount();
    const notes = groups(overview)[0].shadowRoot!;
    expect(notes.querySelector('strong')!.textContent).toBe('bold');
    expect(overview.shadowRoot!.querySelector('b')!.textContent).toBe('html');
    expect(overview.shadowRoot!.querySelectorAll('img')).toHaveLength(1);
    for (const root of [notes, overview.shadowRoot!]) {
      expect(root.querySelectorAll('script')).toHaveLength(0);
      expect([...root.querySelectorAll('img')].every((img) => !img.hasAttribute('onerror'))).toBe(true);
    }
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
  });

  it('passes axe', async () => {
    for (const section of await mount()) await expectNoAxeViolations(section);
  });

  it('uses nodegroup.html with data-field in place of the default markup, and passes axe', async () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      `<template data-${brand.slug}="nodegroup"><h3 data-field="title"></h3><ul><li data-each="rows"><span data-each="items" data-field="label"></span></li></ul></template>`,
    );
    const [overview] = await mount();
    const root = groups(overview)[0].shadowRoot!;
    expect(root.querySelector('h3')!.textContent).toBe('Identity');
    expect(root.querySelector('dl')).toBeNull();
    expect([...root.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['NameBuiltWebsite', 'Notes']);
    await expectNoAxeViolations(overview);
  });
});
