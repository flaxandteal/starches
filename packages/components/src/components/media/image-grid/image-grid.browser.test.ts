import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import '../figure/figure.js';
import './image-grid.js';
import type { ImageGrid } from './image-grid.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-image-grid`;
const figureTag = `${brand.elementPrefix}-figure`;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

async function grid(width: string, count = 3): Promise<ImageGrid> {
  const figures = Array.from({ length: count }, (_, i) => `<${figureTag} src="${pixel}" alt="Picture ${i}" caption="Caption ${i}"></${figureTag}>`).join('');
  document.body.insertAdjacentHTML('beforeend', `<div id="box"><${tag}>${figures}</${tag}></div>`);
  document.querySelector<HTMLElement>('#box')!.style.width = width;
  const el = document.querySelector<ImageGrid>(tag)!;
  await el.updateComplete;
  return el;
}

const columns = (el: ImageGrid) => getComputedStyle(el.shadowRoot!.querySelector('.grid')!).gridTemplateColumns.split(' ').length;

afterEach(() => {
  document.body.replaceChildren();
});

describe('image grid', () => {
  it('places its figures in the grid', async () => {
    const el = await grid('60rem');
    const slot = el.shadowRoot!.querySelector('slot')!;
    expect(slot.assignedElements().map((f) => f.getAttribute('alt'))).toEqual(['Picture 0', 'Picture 1', 'Picture 2']);
  });

  it.each([['20rem', 1], ['36rem', 2], ['60rem', 3]])('in a %s container has %i columns', async (width, count) => {
    const el = await grid(width);
    expect(columns(el)).toBe(count);
  });

  it('passes axe', async () => {
    const el = await grid('60rem');
    await expectNoAxeViolations(el);
  });
});
