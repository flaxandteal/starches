import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/components/record/relations-treegrid/relations-treegrid.js';
import type { RelationsTreegrid, RelationsTreegridData, Treegrid } from '../src/index.js';
import { expectNoAxeViolations } from './axe.js';

const data = (): RelationsTreegridData => ({
  outgoing: [
    { slug: 'a-slug', name: 'Related thing', predicate: 'has part', modelName: 'Barn' },
    { slug: 'b slug', name: '', predicate: 'near', graphId: 'g2' },
  ],
  incoming: [{ slug: 'c', name: 'Neighbour', predicate: 'part of', graphId: 'g3' }],
  resolveModelName: (graphId) => (graphId === 'g2' ? 'Monument' : undefined),
});

async function relations(value: RelationsTreegridData | undefined, label?: string): Promise<{ el: RelationsTreegrid; grid: Treegrid | null }> {
  const el = document.createElement('relations-treegrid');
  if (label) el.setAttribute('aria-label', label);
  el.data = value;
  document.body.append(el);
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector(`${brand.elementPrefix}-treegrid`);
  await grid?.updateComplete;
  return { el, grid };
}

const cellText = (grid: Treegrid) =>
  [...grid.shadowRoot!.querySelectorAll('tbody tr:not([hidden])')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent!.trim()));

afterEach(() => {
  document.body.replaceChildren();
});

describe('relations-treegrid', () => {
  it('keeps its unprefixed tag', () => {
    expect(customElements.get('relations-treegrid')).toBeDefined();
  });

  it('shows outgoing then incoming relations as open groups, as the old element did', async () => {
    const { grid } = await relations(data());
    expect([...grid!.shadowRoot!.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Resource Name', 'Model Type', 'Relationship']);
    expect(cellText(grid!)).toEqual([
      ['Outgoing (2)', '', ''],
      ['Related thing', 'Barn', 'has part'],
      ['(untitled)', 'Monument', 'near'],
      ['Incoming (1)', '', ''],
      ['Neighbour', '', 'part of'],
    ]);
    const groups = [...grid!.shadowRoot!.querySelectorAll('tr[aria-level="1"]')];
    expect(groups.map((tr) => tr.getAttribute('aria-expanded'))).toEqual(['true', 'true']);
    expect([...grid!.shadowRoot!.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'))).toEqual([
      '?slug=a-slug&full=true',
      '?slug=b%20slug&full=true',
      '?slug=c&full=true',
    ]);
  });

  it('leaves out an empty group', async () => {
    const { grid } = await relations({ outgoing: [], incoming: data().incoming });
    expect(cellText(grid!).map((cells) => cells[0])).toEqual(['Incoming (1)', 'Neighbour']);
    expect(grid!.shadowRoot!.querySelector('tr')!.parentElement!.localName).toBe('thead');
  });

  it('labels the grid from its aria-label, or "Linked Resources"', async () => {
    const { grid } = await relations(data());
    expect(grid!.shadowRoot!.querySelector('table')!.getAttribute('aria-label')).toBe('Linked Resources');
    document.body.replaceChildren();
    const labelled = await relations(data(), 'Related records');
    expect(labelled.grid!.shadowRoot!.querySelector('table')!.getAttribute('aria-label')).toBe('Related records');
  });

  it('renders nothing until data is set, then the grid', async () => {
    const { el, grid } = await relations(undefined);
    expect(grid).toBeNull();
    el.data = data();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector(`${brand.elementPrefix}-treegrid`)).not.toBeNull();
  });

  it('navigates with the keyboard through the wrapper', async () => {
    const { grid } = await relations(data());
    const before = document.createElement('button');
    document.body.prepend(before);
    before.focus();
    await userEvent.tab();
    await userEvent.keyboard('{ArrowLeft}');
    await grid!.updateComplete;
    expect(cellText(grid!)[1]).toEqual(['Incoming (1)', '', '']);
    await userEvent.keyboard('{ArrowDown}');
    expect(grid!.shadowRoot!.activeElement!.textContent).toContain('Incoming (1)');
  });

  it('has no axe violations', async () => {
    const { el } = await relations(data());
    await expectNoAxeViolations(el);
  });
});
