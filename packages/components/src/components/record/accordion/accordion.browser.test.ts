/// <reference types="@vitest/browser/providers/playwright" />
import { brand } from '@starches/contracts';
import { cdp, commands, userEvent } from '@vitest/browser/context';
import type { RenderedSection } from '@starches/templates/runtime';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import '../section/section.js';
import type { Accordion } from './accordion.js';
import type { Section } from '../section/section.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

// Files under src are type-checked; the command is registered in vitest.config.ts.
declare module '@vitest/browser/context' {
  interface BrowserCommands {
    builtTokens: () => Promise<{ css: string }>;
  }
}

const sectionTag = `${brand.elementPrefix}-section`;
const groupTag = `${brand.elementPrefix}-nodegroup`;
const accordionTag = `${brand.elementPrefix}-accordion`;
const sheet = new CSSStyleSheet();

const group = (title: string, label: string, text: string) => ({
  type: 'group' as const, title, rows: [[{ type: 'field' as const, label, values: [{ text, kind: 'text' as const }] }]],
});

const twoGroups: RenderedSection = { title: 'Overview', blocks: [group('Names', 'Name', 'Quill Mill'), group('Addresses', 'Suburb', 'Tarnside')] };

type Updating = HTMLElement & { updateComplete: Promise<boolean> };

async function settle(root: ParentNode): Promise<void> {
  const elements = [...root.querySelectorAll<Updating>('*')].filter((el) => el.tagName.includes('-'));
  await Promise.all(elements.map((el) => el.updateComplete));
  for (const el of elements) if (el.shadowRoot) await settle(el.shadowRoot);
}

async function mount(data: RenderedSection): Promise<Section> {
  const section = document.createElement(sectionTag) as Section;
  section.data = data;
  document.body.append(section);
  await settle(document);
  return section;
}

const accordions = (section: Section) =>
  [...section.shadowRoot!.querySelectorAll(groupTag)].map((g) => g.shadowRoot!.querySelector<Accordion>(accordionTag)!);
const details = (accordion: Accordion) => accordion.shadowRoot!.querySelector('details')!;
const openStates = (section: Section) => accordions(section).map((a) => details(a).open);
const openAll = (section: Section) => section.shadowRoot!.querySelector<HTMLButtonElement>('[part="open-all"]');

beforeAll(async () => {
  const result = await commands.builtTokens();
  sheet.replaceSync(result.css);
  document.adoptedStyleSheets = [sheet];
});

afterAll(() => {
  document.adoptedStyleSheets = [];
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('accordion', () => {
  it('draws each group as an open details whose summary holds the group heading', async () => {
    const section = await mount(twoGroups);
    expect(accordions(section)).toHaveLength(2);
    expect(openStates(section)).toEqual([true, true]);
    const [names] = section.shadowRoot!.querySelectorAll(groupTag);
    const heading = names.shadowRoot!.querySelector('h3')!;
    expect(heading.assignedSlot!.closest('summary')).not.toBeNull();
    expect(heading.textContent!.trim()).toBe('Names');
  });

  it('opens and closes from the keyboard', async () => {
    const section = await mount(twoGroups);
    const [first] = accordions(section);
    const summary = first.shadowRoot!.querySelector('summary')!;
    summary.focus();
    expect(first.shadowRoot!.activeElement).toBe(summary);
    await userEvent.keyboard('{Enter}');
    await settle(document);
    expect(details(first).open).toBe(false);
    expect(first.open).toBe(false);
    await userEvent.keyboard(' ');
    await settle(document);
    expect(details(first).open).toBe(true);
    expect(first.open).toBe(true);
  });

  it('closes all and opens all, including items toggled by hand', async () => {
    const section = await mount(twoGroups);
    const button = openAll(section)!;
    expect(button.textContent).toBe('Close all');

    accordions(section)[0].shadowRoot!.querySelector('summary')!.click();
    await settle(document);
    expect(openStates(section)).toEqual([false, true]);

    button.click();
    await settle(document);
    expect(openStates(section)).toEqual([false, false]);
    expect(button.textContent).toBe('Open all');

    accordions(section)[1].shadowRoot!.querySelector('summary')!.click();
    await settle(document);
    expect(openStates(section)).toEqual([false, true]);

    button.click();
    await settle(document);
    expect(openStates(section)).toEqual([true, true]);
    expect(button.textContent).toBe('Close all');
  });

  it('starts a group added after "Close all" closed', async () => {
    const section = await mount(twoGroups);
    openAll(section)!.click();
    await settle(document);
    expect(openStates(section)).toEqual([false, false]);

    section.data = { ...twoGroups, blocks: [...twoGroups.blocks, group('Dates', 'Built', '1820')] };
    await settle(document);
    expect(openStates(section)).toEqual([false, false, false]);
  });

  it('has no open-all control for a single group', async () => {
    const section = await mount({ title: 'Location', blocks: [group('Addresses', 'Suburb', 'Tarnside')] });
    expect(accordions(section)).toHaveLength(1);
    expect(openAll(section)).toBeNull();
  });

  it('passes axe open and closed', async () => {
    const section = await mount(twoGroups);
    await expectNoAxeViolations(document.body);
    openAll(section)!.click();
    await settle(document);
    expect(openStates(section)).toEqual([false, false]);
    await expectNoAxeViolations(document.body);
  });

  it('stops the icon turning under reduced motion', async () => {
    const section = await mount(twoGroups);
    const summary = accordions(section)[0].shadowRoot!.querySelector('summary')!;
    const duration = () => getComputedStyle(summary, '::after').transitionDuration;
    expect(duration()).toBe('0.15s');
    const session = cdp();
    await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      expect(duration()).toBe('1e-05s');
    } finally {
      await session.send('Emulation.setEmulatedMedia', { features: [] });
    }
  });
});
