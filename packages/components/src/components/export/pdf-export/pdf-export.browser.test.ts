import { brand } from '@starches/contracts';
import { commands } from '@vitest/browser/context';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '../../record/asset-page/asset-page.js';
import './pdf-export.js';
import type { AssetPage } from '../../record/asset-page/asset-page.js';
import type { AssetRecord } from '../../../context/record.js';
import type { PdfExport } from './pdf-export.js';
import { downloadRecordPdf } from '../pdf-document/pdf-document.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

vi.mock('../pdf-document/pdf-document.js', () => ({ downloadRecordPdf: vi.fn() }));

const pageTag = `${brand.elementPrefix}-asset-page`;
const exportTag = `${brand.elementPrefix}-pdf-export`;
const sheet = new CSSStyleSheet();
const download = vi.mocked(downloadRecordPdf);

const content = { title: [], intro: [], sections: [{ title: 'A', blocks: [] }] };

function record(withContent = true): AssetRecord {
  return { id: 'r', graphId: 'g', title: 'Mill', publicView: true, nodes: new Map(), images: [], content: withContent ? content : undefined };
}

async function mount(rec: AssetRecord | undefined, inner = ''): Promise<PdfExport> {
  document.body.innerHTML = `<${pageTag}><${exportTag}>${inner}</${exportTag}></${pageTag}>`;
  const page = document.querySelector<AssetPage>(pageTag)!;
  const el = document.querySelector<PdfExport>(exportTag)!;
  page.record = rec;
  await page.updateComplete;
  await el.updateComplete;
  return el;
}

const defaultButton = (el: PdfExport) => el.shadowRoot!.querySelector('button')!;

beforeAll(async () => {
  const built = (await commands.builtTokens()) as unknown as { css: string };
  sheet.replaceSync(built.css);
  document.adoptedStyleSheets = [sheet];
});

afterAll(() => {
  document.adoptedStyleSheets = [];
});

afterEach(() => {
  document.body.replaceChildren();
  download.mockReset();
});

describe('pdf-export', () => {
  it('renders nothing without a record, or while the record has no page plan', async () => {
    const without = await mount(undefined);
    expect(without.shadowRoot!.querySelector('slot')).toBeNull();
    expect(without.shadowRoot!.querySelector('button')).toBeNull();
    const empty = await mount(record(false));
    expect(empty.shadowRoot!.querySelector('slot')).toBeNull();
  });

  it('shows its button once the provider has a record with a page plan', async () => {
    const el = await mount(undefined);
    const page = document.querySelector<AssetPage>(pageTag)!;
    page.record = record();
    await page.updateComplete;
    await el.updateComplete;
    expect(defaultButton(el).textContent).toBe('Download PDF');
  });

  it('runs the download once with the record when the slotted button is clicked, and keeps its classes', async () => {
    const rec = record();
    const el = await mount(rec, '<button class="x">Get PDF</button>');
    const button = el.querySelector('button')!;
    button.click();
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    expect(download).toHaveBeenCalledWith(rec);
    expect(button.className).toBe('x');
    expect(el.shadowRoot!.querySelector('slot')!.assignedElements()).toEqual([button]);
  });

  it('shows a default button with no child, and it downloads', async () => {
    const rec = record();
    const el = await mount(rec);
    const button = defaultButton(el);
    expect(button.textContent).toBe('Download PDF');
    button.click();
    await vi.waitFor(() => expect(download).toHaveBeenCalledWith(rec));
  });

  it('disables the button and marks it busy while the download runs', async () => {
    let finish!: () => void;
    download.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const el = await mount(record(), '<button>Get PDF</button>');
    const button = el.querySelector('button')!;
    button.click();
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(el.shadowRoot!.querySelector('[role="status"]')?.textContent).toBe('Preparing PDF');
    finish();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(button.getAttribute('aria-busy')).toBe('false');
  });

  it('disables the default button while pending too', async () => {
    let finish!: () => void;
    download.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    const el = await mount(record());
    defaultButton(el).click();
    await vi.waitFor(() => expect(defaultButton(el).disabled).toBe(true));
    expect(defaultButton(el).getAttribute('aria-busy')).toBe('true');
    finish();
    await vi.waitFor(() => expect(defaultButton(el).disabled).toBe(false));
  });

  it('shows the error and enables the button again when the download fails', async () => {
    download.mockRejectedValue(new Error('no fonts'));
    const el = await mount(record(), '<button>Get PDF</button>');
    const button = el.querySelector('button')!;
    button.click();
    await vi.waitFor(() => expect(el.shadowRoot!.querySelector('[role="alert"]')?.textContent).toBe('The PDF could not be made. Try again.'));
    expect(button.disabled).toBe(false);
  });

  it('is at least 24 by 24 pixels and passes axe', async () => {
    const el = await mount(record());
    const { width, height } = defaultButton(el).getBoundingClientRect();
    expect(width).toBeGreaterThanOrEqual(24);
    expect(height).toBeGreaterThanOrEqual(24);
    await expectNoAxeViolations(el);
  });
});
