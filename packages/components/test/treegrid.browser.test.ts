import { brand } from '@starches/contracts';
import { userEvent } from '@vitest/browser/context';
import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import '../src/components/record/treegrid/treegrid.js';
import type { Treegrid, TreegridData } from '../src/index.js';
import { expectNoAxeViolations } from './axe.js';

const tag = `${brand.elementPrefix}-treegrid`;

const data = (): TreegridData => ({
  ariaLabel: 'Graph structure',
  columns: [{ label: 'Node', width: '50%' }, { label: 'Alias' }, { label: 'Kind' }],
  rows: [
    {
      cells: [{ text: 'Building', title: 'node-1' }, { text: 'building', pill: true }, 'semantic'],
      children: [
        { cells: [{ text: 'Name', href: '#name' }, 'name', 'string'] },
        { cells: ['Parts', 'parts', 'semantic'], expanded: false, children: [{ cells: ['Roof', 'roof', 'string'] }] },
      ],
    },
    { cells: ['Notes', 'notes', 'string'] },
    { cells: ['Place', 'place', 'semantic'], children: [{ cells: ['Grid ref', 'grid_ref', 'string'] }] },
  ],
});

async function grid(over: Partial<Treegrid> = {}): Promise<Treegrid> {
  const before = document.createElement('button');
  before.textContent = 'before';
  const after = document.createElement('button');
  after.textContent = 'after';
  const el = document.createElement(tag);
  Object.assign(el, { data: data() }, over);
  document.body.append(before, el, after);
  await el.updateComplete;
  return el;
}

const rows = (el: Treegrid) => [...el.shadowRoot!.querySelectorAll<HTMLTableRowElement>('tbody tr')];
const row = (el: Treegrid, key: string) => el.shadowRoot!.querySelector<HTMLTableRowElement>(`tr[data-key="${key}"]`)!;
const active = (el: Treegrid) => el.shadowRoot!.activeElement;
const visibleText = (el: Treegrid) => rows(el).filter((r) => !r.hidden).map((r) => r.cells[0].textContent!.trim());

async function press(el: Treegrid, keys: string): Promise<void> {
  await userEvent.keyboard(keys);
  await el.updateComplete;
}

/** Tabs from the button before the grid onto its single tab stop. */
async function enter(el: Treegrid): Promise<void> {
  (el.previousElementSibling as HTMLElement).focus();
  await userEvent.tab();
  await el.updateComplete;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('treegrid', () => {
  it('registers <elementPrefix>-treegrid from brand', () => {
    expect(customElements.get(tag)).toBeDefined();
  });

  it('renders every row with its level, position and open state, and hides the children of a closed row', async () => {
    const el = await grid();
    const table = el.shadowRoot!.querySelector('table')!;
    expect(table.getAttribute('role')).toBe('treegrid');
    expect(table.getAttribute('aria-label')).toBe('Graph structure');
    expect([...el.shadowRoot!.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Node', 'Alias', 'Kind']);
    expect(el.shadowRoot!.querySelector('col')!.style.width).toBe('50%');

    expect(rows(el).map((r) => [r.dataset.key, r.getAttribute('aria-level'), r.getAttribute('aria-posinset'), r.getAttribute('aria-setsize'), r.getAttribute('aria-expanded')])).toEqual([
      ['0', '1', '1', '3', 'true'],
      ['0.0', '2', '1', '2', null],
      ['0.1', '2', '2', '2', 'false'],
      ['0.1.0', '3', '1', '1', null],
      ['1', '1', '2', '3', null],
      ['2', '1', '3', '3', 'true'],
      ['2.0', '2', '1', '1', null],
    ]);
    expect(visibleText(el)).toEqual(['Building', 'Name', 'Parts', 'Notes', 'Place', 'Grid ref']);
  });

  it('draws default cells as text, a tooltip, a pill and a link', async () => {
    const el = await grid();
    const first = row(el, '0').cells;
    expect(first[0].title).toBe('node-1');
    expect(first[1].querySelector('.pill')!.textContent).toBe('building');
    expect(row(el, '0.0').cells[0].querySelector('a')!.getAttribute('href')).toBe('#name');
  });

  it('drops a link whose URL has an unsafe scheme', async () => {
    const el = await grid({ data: { columns: [{ label: 'A' }], rows: [{ cells: [{ text: 'x', href: 'javascript:alert(1)' }] }] } });
    const link = rows(el)[0].querySelector('a')!;
    expect(link.textContent).toBe('x');
    expect(link.hasAttribute('href')).toBe(false);
  });

  it('takes the label attribute over the data label', async () => {
    const el = await grid({ label: 'Card tree' });
    expect(el.shadowRoot!.querySelector('table')!.getAttribute('aria-label')).toBe('Card tree');
  });

  it('has one tab stop: Tab enters on the first row and leaves the grid on the next press', async () => {
    const el = await grid();
    const tabbable = [...el.shadowRoot!.querySelectorAll<HTMLElement>('tr, a')].filter((node) => node.tabIndex === 0);
    expect(tabbable).toEqual([row(el, '0')]);

    await enter(el);
    expect(active(el)).toBe(row(el, '0'));
    await userEvent.tab();
    expect(document.activeElement).toBe(el.nextElementSibling);
  });

  it('keeps the tab stop on the row last focused', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowDown}{ArrowDown}');
    expect(active(el)).toBe(row(el, '0.1'));
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    expect(active(el)).toBe(row(el, '0.1'));
    expect(row(el, '0').tabIndex).toBe(-1);
  });

  it('makes the links of the focused row tabbable and no others', async () => {
    const el = await grid();
    const link = row(el, '0.0').querySelector('a')!;
    expect(link.tabIndex).toBe(-1);
    await enter(el);
    await press(el, '{ArrowDown}');
    expect(link.tabIndex).toBe(0);
    await userEvent.tab();
    expect(active(el)).toBe(link);
    await press(el, '{ArrowDown}');
    expect(link.tabIndex).toBe(-1);
  });

  it('moves between visible rows with ArrowUp and ArrowDown, skipping hidden ones and stopping at the ends', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowUp}');
    expect(active(el)).toBe(row(el, '0'));
    await press(el, '{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(active(el)).toBe(row(el, '1'));
    await press(el, '{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(active(el)).toBe(row(el, '2.0'));
    await press(el, '{ArrowUp}');
    expect(active(el)).toBe(row(el, '2'));
  });

  it('ArrowRight opens a closed row, then moves into its cells; ArrowLeft goes back to the row', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowDown}{ArrowDown}{ArrowRight}');
    expect(row(el, '0.1').getAttribute('aria-expanded')).toBe('true');
    expect(row(el, '0.1.0').hidden).toBe(false);
    expect(active(el)).toBe(row(el, '0.1'));

    await press(el, '{ArrowRight}');
    expect(active(el)).toBe(row(el, '0.1').cells[0]);
    await press(el, '{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(active(el)).toBe(row(el, '0.1').cells[2]);
    await press(el, '{ArrowLeft}');
    expect(active(el)).toBe(row(el, '0.1').cells[1]);
    await press(el, '{ArrowLeft}{ArrowLeft}');
    expect(active(el)).toBe(row(el, '0.1'));
  });

  it('ArrowLeft closes an open row, then moves to its parent', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowLeft}');
    expect(row(el, '0').getAttribute('aria-expanded')).toBe('false');
    expect(visibleText(el)).toEqual(['Building', 'Notes', 'Place', 'Grid ref']);

    await press(el, '{ArrowRight}{ArrowDown}{ArrowLeft}');
    expect(active(el)).toBe(row(el, '0'));
  });

  it('keeps the column when moving between rows from a cell', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowRight}{ArrowRight}');
    expect(active(el)).toBe(row(el, '0').cells[1]);
    await press(el, '{ArrowDown}{ArrowDown}');
    expect(active(el)).toBe(row(el, '0.1').cells[1]);
  });

  it('focuses a link in a cell rather than the cell', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowDown}{ArrowRight}');
    expect(active(el)).toBe(row(el, '0.0').querySelector('a'));
  });

  it('Home and End go to the first and last row from a row, and the first and last cell from a cell', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{End}');
    expect(active(el)).toBe(row(el, '2.0'));
    await press(el, '{Home}');
    expect(active(el)).toBe(row(el, '0'));

    await press(el, '{ArrowRight}{ArrowRight}');
    await press(el, '{End}');
    expect(active(el)).toBe(row(el, '0').cells[2]);
    await press(el, '{Home}');
    expect(active(el)).toBe(row(el, '0').cells[0]);
  });

  it('Control+Home and Control+End go to the first and last row in the same column', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowRight}{ArrowRight}');
    await press(el, '{Control>}{End}{/Control}');
    expect(active(el)).toBe(row(el, '2.0').cells[1]);
    await press(el, '{Control>}{Home}{/Control}');
    expect(active(el)).toBe(row(el, '0').cells[1]);
  });

  it('ignores arrows with Shift, Alt or Meta held', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{Shift>}{ArrowDown}{/Shift}{Alt>}{ArrowDown}{/Alt}');
    expect(active(el)).toBe(row(el, '0'));
  });

  it('Enter in the first cell toggles the row', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowRight}');
    await press(el, '{Enter}');
    expect(row(el, '0').getAttribute('aria-expanded')).toBe('false');
    await press(el, '{Enter}');
    expect(row(el, '0').getAttribute('aria-expanded')).toBe('true');
  });

  it('leaves Enter on a link to the browser (named fix: the old grids swallowed it)', async () => {
    const el = await grid();
    let prevented: boolean | undefined;
    await enter(el);
    await press(el, '{ArrowDown}{ArrowRight}');
    document.addEventListener('keydown', (event) => { prevented = event.defaultPrevented; }, { once: true });
    await press(el, '{Enter}');
    expect(prevented).toBe(false);
    expect(location.hash).toBe('#name');
    history.replaceState(null, '', location.pathname + location.search);
  });

  it('a click on the expander or a double click on the row toggles it', async () => {
    const el = await grid();
    await userEvent.click(row(el, '2').querySelector('[data-expander]')!);
    await el.updateComplete;
    expect(row(el, '2').getAttribute('aria-expanded')).toBe('false');
    expect(row(el, '2.0').hidden).toBe(true);

    await userEvent.dblClick(row(el, '0.1').cells[1]);
    await el.updateComplete;
    expect(row(el, '0.1').getAttribute('aria-expanded')).toBe('true');
  });

  it('toggleExpandAll opens every row, then restores the starting state', async () => {
    const el = await grid();
    await userEvent.click(row(el, '2').querySelector('[data-expander]')!);
    expect(el.toggleExpandAll()).toBe(true);
    await el.updateComplete;
    expect(rows(el).every((r) => !r.hidden)).toBe(true);
    expect(row(el, '2').getAttribute('aria-expanded')).toBe('true');

    expect(el.toggleExpandAll()).toBe(false);
    await el.updateComplete;
    expect(row(el, '0.1').getAttribute('aria-expanded')).toBe('false');
    expect(row(el, '0.1.0').hidden).toBe(true);
  });

  it('new data forgets what was opened and puts the tab stop back on the first row', async () => {
    const el = await grid();
    await enter(el);
    await press(el, '{ArrowDown}{ArrowDown}{ArrowRight}');
    el.data = data();
    await el.updateComplete;
    expect(row(el, '0.1').getAttribute('aria-expanded')).toBe('false');
    expect(rows(el).filter((r) => r.tabIndex === 0)).toEqual([row(el, '0')]);
  });

  it('draws cells from renderRow when given, with the row and its level', async () => {
    const seen: number[] = [];
    const el = await grid({
      renderRow: (r, level) => {
        seen.push(level);
        const first = r.cells![0];
        const text = typeof first === 'string' ? first : first?.text;
        return [html`<strong>${text}</strong>`, html`<button type="button">Raw</button>`, `level ${level}`];
      },
    });
    expect(seen).toEqual([1, 2, 2, 3, 1, 1, 2]);
    expect(row(el, '0').cells[0].querySelector('strong')!.textContent).toBe('Building');
    expect(row(el, '0.1.0').cells[2].textContent).toBe('level 3');

    await enter(el);
    await press(el, '{ArrowRight}{ArrowRight}');
    expect(active(el)).toBe(row(el, '0').querySelector('button'));
  });

  it('renders nothing without data', async () => {
    const el = await grid({ data: undefined });
    expect(el.shadowRoot!.querySelector('table')).toBeNull();
  });

  it('has no axe violations', async () => {
    const el = await grid();
    await expectNoAxeViolations(el);
  });
});
