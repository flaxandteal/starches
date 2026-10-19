import { afterEach, describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from './axe';

function mount(html: string): HTMLElement {
  const el = document.createElement('main');
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe('expectNoAxeViolations', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('passes an accessible fixture', async () => {
    const el = mount('<h1>Search</h1><img src="data:," alt="Map of the area"><button>Go</button>');
    await expectNoAxeViolations(el);
  });

  it('fails an image with no alt and a button with no name, naming both rules', async () => {
    const el = mount('<h1>Search</h1><img src="data:,"><button></button>');
    await expect(expectNoAxeViolations(el)).rejects.toThrow(/image-alt[\s\S]*button-name|button-name[\s\S]*image-alt/);
  });
});
