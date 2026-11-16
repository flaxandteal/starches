import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './map-popup.js';
import type { MapPopup } from './map-popup.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-map-popup`;

async function popup(data: Record<string, unknown>): Promise<MapPopup> {
  const el = document.createElement(tag) as MapPopup;
  el.data = data;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('map-popup', () => {
  it('shows the title, the excerpt as sanitised markdown, and an Open link', async () => {
    const el = await popup({ title: 'Mill', excerpt: '  A **fine** mill <img src=x alt="" onerror=alert(1)>  ', url: '/mill' });
    const root = el.shadowRoot!;
    expect(root.querySelector('h3')!.textContent).toBe('Mill');
    expect(root.querySelector('[part=excerpt] strong')!.textContent).toBe('fine');
    expect(root.querySelector('[part=excerpt] img')!.hasAttribute('onerror')).toBe(false);
    expect(root.querySelector('a')!.getAttribute('href')).toBe('/mill');
    await expectNoAxeViolations(el);
  });

  it('drops a link with an unsafe scheme', async () => {
    const el = await popup({ title: 'Mill', url: 'javascript:alert(1)' });
    const link = el.shadowRoot!.querySelector('a')!;
    expect(link.textContent).toBe('Open');
    expect(link.hasAttribute('href')).toBe(false);
  });

  it('passes focus on the host to its link', async () => {
    const el = await popup({ title: 'Mill', url: '/mill' });
    el.focus();
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('a'));
  });
});
