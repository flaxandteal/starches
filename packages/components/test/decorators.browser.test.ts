import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import type { Accordion } from '../src/components/record/accordion/accordion.js';
import '../src/components/record/accordion/accordion.js';

describe('experimental decorators take effect', () => {
  afterEach(() => document.body.replaceChildren());

  it('a reactive property re-renders, reflects, and reads its attribute', async () => {
    const accordion = document.createElement(`${brand.elementPrefix}-accordion`) as Accordion;
    document.body.append(accordion);
    await accordion.updateComplete;
    const details = accordion.shadowRoot!.querySelector('details')!;
    expect(accordion.open).toBe(false);
    expect(details.open).toBe(false);

    accordion.open = true;
    await accordion.updateComplete;
    expect(details.open).toBe(true);
    expect(accordion.hasAttribute('open')).toBe(true);

    accordion.removeAttribute('open');
    await accordion.updateComplete;
    expect(accordion.open).toBe(false);
    expect(details.open).toBe(false);
  });
});
