// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toggleInstructions } from '../src/search';

vi.mock('/packages/pagefind/src/page/pagefind.ts', () => ({ loadPagefind: vi.fn(), mountSearchUi: vi.fn() }));

describe('toggleInstructions', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('hides the map cover text, the search prompt and the help text once there are results, and shows them again', () => {
    document.body.innerHTML = '<div id="map-instructions"></div><div id="instructions"></div><div id="help-content"></div>';
    const hidden = () => ['map-instructions', 'instructions', 'help-content'].map((id) => document.getElementById(id)!.classList.contains('instructions-hidden'));

    toggleInstructions(true);
    expect(hidden()).toEqual([true, true, true]);
    toggleInstructions(false);
    expect(hidden()).toEqual([false, false, false]);
  });

  it('does nothing when the page has neither element', () => {
    expect(() => toggleInstructions(true)).not.toThrow();
  });
});
