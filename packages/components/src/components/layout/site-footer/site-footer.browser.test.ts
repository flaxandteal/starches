import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './site-footer.js';
import type { SiteFooter } from './site-footer.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-site-footer`;
const links = [{ label: 'Accessibility', url: '/accessibility/' }, { label: 'Privacy', url: '/privacy/' }];

async function footer(children = ''): Promise<SiteFooter> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} links='${JSON.stringify(links)}'>${children}</${tag}>`);
  const el = document.querySelector(tag) as SiteFooter;
  await el.updateComplete;
  return el;
}

afterEach(() => {
  document.documentElement.removeAttribute('style');
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('site footer', () => {
  it('is the content info, with its links and the credit inside', async () => {
    const root = (await footer()).shadowRoot!;
    expect(root.querySelector('footer nav')?.getAttribute('aria-label')).toBe('Footer');
    expect([...root.querySelectorAll('nav a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Accessibility', '/accessibility/'], ['Privacy', '/privacy/']]);
    const credit = root.querySelector(`${brand.elementPrefix}-credit`)!;
    await (credit as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(credit.shadowRoot!.querySelector('a')?.textContent).toBe(brand.creditName);
  });

  it('draws the credit link in the footer link colour, not the page link colour', async () => {
    document.documentElement.style.setProperty(`${brand.cssPrefix}-footer-link`, 'rgb(1, 2, 3)');
    document.documentElement.style.setProperty(`${brand.cssPrefix}-color-text-link`, 'rgb(9, 9, 9)');
    const root = (await footer()).shadowRoot!;
    const credit = root.querySelector(`${brand.elementPrefix}-credit`)!;
    await (credit as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(getComputedStyle(credit.shadowRoot!.querySelector('a')!).color).toBe('rgb(1, 2, 3)');
  });

  it('keeps the credit on one line beside the links at desktop width', async () => {
    const el = await footer();
    el.style.width = '1280px';
    const credit = el.shadowRoot!.querySelector(`${brand.elementPrefix}-credit`)!;
    await (credit as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    const p = credit.shadowRoot!.querySelector('p')!;
    const { height } = p.getBoundingClientRect();
    expect(height).toBeGreaterThan(0);
    expect(height).toBeLessThan(2 * parseFloat(getComputedStyle(p).fontSize));
  });

  it('takes the site\'s own links and credit in their slots', async () => {
    const el = await footer('<ul slot="links"><li><a href="/c/">Contact</a></li></ul><p slot="credit">Data from the Ravensfold HER</p>');
    const assigned = (name: string) => el.shadowRoot!.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)!.assignedElements().map((n) => n.textContent);
    expect(assigned('links')).toEqual(['Contact']);
    expect(assigned('credit')).toEqual(['Data from the Ravensfold HER']);
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await footer());
  });
});
