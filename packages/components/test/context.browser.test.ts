import { ContextProvider, createContext } from '@lit/context';
import { brand, eventName, type CoreApi } from '@starches/contracts';
import { LitElement, html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { consumeInstance, instanceContext, provideInstance } from '../src/context.js';

const tag = `${brand.elementPrefix}-context-probe`;

class Probe extends LitElement {
  instance = consumeInstance(this);
  render() {
    return html`<span>${this.instance.value?.has('x') ? 'has x' : 'no x'}</span>`;
  }
}
customElements.define(tag, Probe);

const fake = (has: boolean) => ({ has: () => has }) as unknown as CoreApi;

async function probe(parent: Element | ShadowRoot): Promise<Probe> {
  const el = document.createElement(tag) as Probe;
  parent.append(el);
  await el.updateComplete;
  return el;
}
const text = (el: Probe) => el.shadowRoot!.querySelector('span')!.textContent;

afterEach(() => {
  document.body.replaceChildren();
});

// A provider on body outlives the test, so the body case runs last and the rest use their own host.
function host(): HTMLElement {
  const div = document.createElement('div');
  document.body.append(div);
  return div;
}

describe('site instance context', () => {
  it('with no provider emits one error event and does not throw', async () => {
    const errors: Event[] = [];
    document.body.addEventListener(eventName('error'), (e) => errors.push(e));
    const el = await probe(document.body);
    expect(errors).toHaveLength(1);
    expect((errors[0] as CustomEvent).detail).toBeInstanceOf(Error);
    expect(text(el)).toBe('no x');
  });

  it('reads an instance provided on a wrapper', async () => {
    const wrapper = host();
    provideInstance(wrapper, fake(true));
    expect(text(await probe(wrapper))).toBe('has x');
  });

  it('reads through two shadow roots', async () => {
    const outer = host();
    provideInstance(outer, fake(true));
    const middle = document.createElement('div');
    outer.attachShadow({ mode: 'open' }).append(middle);
    const inner = document.createElement('div');
    middle.attachShadow({ mode: 'open' }).append(inner);
    expect(text(await probe(inner.attachShadow({ mode: 'open' })))).toBe('has x');
  });

  it('follows a replaced instance', async () => {
    const wrapper = host();
    const provider = provideInstance(wrapper, fake(false));
    const el = await probe(wrapper);
    expect(text(el)).toBe('no x');
    provider.setValue(fake(true));
    await el.updateComplete;
    expect(text(el)).toBe('has x');
  });

  it('matches a provider made from a second copy of the context', async () => {
    const copy = createContext<CoreApi>(Symbol.for(`${brand.slug}:instance`));
    expect(copy).toBe(instanceContext);
    const wrapper = host();
    new ContextProvider(wrapper, { context: copy, initialValue: fake(true) });
    expect(text(await probe(wrapper))).toBe('has x');
  });

  it('reads an instance provided on body', async () => {
    provideInstance(document.body, fake(true));
    expect(text(await probe(document.body))).toBe('has x');
  });
});
