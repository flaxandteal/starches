import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './skip-link.js';
import type { SkipLink } from './skip-link.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-skip-link`;

async function page(): Promise<{ el: SkipLink; main: HTMLElement }> {
  document.body.insertAdjacentHTML('beforeend', `<${tag}></${tag}><main id="main" tabindex="-1"><h1>Content</h1></main>`);
  const el = document.querySelector(tag) as SkipLink;
  await el.updateComplete;
  return { el, main: document.getElementById('main')! };
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('skip link', () => {
  // Tab and Enter are pressed in test/site-chrome.e2e.test.ts: under the full suite, userEvent here hit another file's detached frame.
  it('shows while focused, and activating it moves focus to main', async () => {
    const { el, main } = await page();
    const link = el.shadowRoot!.querySelector('a')!;
    expect(link.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    link.focus();
    expect(el.shadowRoot!.activeElement).toBe(link);
    expect(link.textContent).toBe('Skip to main content');
    expect(link.getBoundingClientRect().width).toBeGreaterThan(10);
    link.click();
    expect(document.activeElement).toBe(main);
  });

  it('skips to the target it names', async () => {
    const { el } = await page();
    document.body.insertAdjacentHTML('beforeend', '<div id="content" tabindex="-1"></div>');
    el.target = 'content';
    await el.updateComplete;
    el.shadowRoot!.querySelector('a')!.click();
    expect(document.activeElement?.id).toBe('content');
  });

  it('stays on the page when a <base href> points elsewhere', async () => {
    const base = document.createElement('base');
    base.href = 'https://example.org/elsewhere/';
    document.head.append(base);
    try {
      const { el, main } = await page();
      el.shadowRoot!.querySelector('a')!.click();
      expect(document.activeElement).toBe(main);
    } finally {
      base.remove();
    }
  });

  it('leaves the link to the browser when its target is missing', async () => {
    const { el } = await page();
    el.target = 'nowhere';
    await el.updateComplete;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    el.shadowRoot!.querySelector('a')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    click.preventDefault();
  });

  it('passes axe', async () => {
    const { el } = await page();
    await expectNoAxeViolations(el);
  });
});
