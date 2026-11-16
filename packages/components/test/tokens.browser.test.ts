import { brand } from '@starches/contracts';
import { commands } from '@vitest/browser/context';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../src/components/search/result-card/result-card.js';
import type { ResultCard } from '../src/index.js';
import { expectNoAxeViolations } from './axe.js';

const tag = `${brand.elementPrefix}-result-card`;
const sheet = new CSSStyleSheet();
let built: { tokens: { path: string; value: string }[] };

async function card(): Promise<ResultCard> {
  const el = document.createElement(tag) as ResultCard;
  el.data = { title: 'Old Mill', url: 'https://example.org/mill', excerpt: 'A mill' };
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const border = (el: ResultCard) => getComputedStyle(el.shadowRoot!.querySelector('article')!).borderTopColor;

// A resolved colour string, the way the browser reports it.
function computed(value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  document.body.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

beforeAll(async () => {
  const result = (await commands.builtTokens()) as unknown as { css: string; tokens: typeof built.tokens };
  built = result;
  sheet.replaceSync(result.css);
  document.adoptedStyleSheets = [sheet];
});

afterAll(() => {
  document.adoptedStyleSheets = [];
  document.documentElement.style.removeProperty(`${brand.cssPrefix}-color-border-default`);
});

describe('result-card tokens', () => {
  it('takes its border colour from the card.border token', async () => {
    const expected = built.tokens.find((t) => t.path === 'card.border')!.value;
    expect(border(await card())).toBe(computed(expected));
  });

  it('follows a site override of the semantic border colour', async () => {
    const el = await card();
    document.documentElement.style.setProperty(`${brand.cssPrefix}-color-border-default`, 'rgb(1, 2, 3)');
    expect(border(el)).toBe('rgb(1, 2, 3)');
  });

  it('passes axe under the default theme', async () => {
    await expectNoAxeViolations(await card());
  });
});
