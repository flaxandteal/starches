import { brand } from '@starches/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import './notice.js';
import type { Notice } from './notice.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-notice`;

async function notice(message: string, action = ''): Promise<Notice> {
  const el = document.createElement(tag) as Notice;
  el.message = message;
  el.innerHTML = action;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const status = (el: Notice) => el.shadowRoot!.querySelector('[role="status"]')!;

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll(`template[data-${brand.slug}]`).forEach((t) => t.remove());
});

describe('notice', () => {
  it('has its status region on the first render, empty without a message', async () => {
    const el = await notice('');
    expect(status(el)).not.toBeNull();
    expect(status(el).textContent?.trim()).toBe('');
    expect(el.shadowRoot!.querySelector('slot')).toBeNull();
  });

  it('shows the message and the slotted action once a message is set', async () => {
    const el = await notice('Filtered to the map area', '<button type="button">Clear</button>');
    expect(status(el).textContent).toContain('Filtered to the map area');
    const slot = el.shadowRoot!.querySelector('slot')!;
    expect(slot.assignedElements()[0].textContent).toBe('Clear');
  });

  it('changes text when the message changes', async () => {
    const el = await notice('One');
    el.message = 'Two';
    await el.updateComplete;
    expect(status(el).textContent).toContain('Two');
  });

  it('uses a page template in place of the markup', async () => {
    document.head.insertAdjacentHTML('beforeend', `<template data-${brand.slug}="notice"><em data-field="message"></em></template>`);
    const el = await notice('Hello');
    expect(status(el).querySelector('em')?.textContent).toBe('Hello');
    expect(status(el).querySelector('[part="message"]')).toBeNull();
    await expectNoAxeViolations(el);
  });

  it('passes axe', async () => {
    await expectNoAxeViolations(await notice('Filtered', '<button type="button">Clear</button>'));
  });
});
