import { afterEach, describe, expect, it, vi } from 'vitest';
import { toggleInstructions } from '../search';

vi.mock('../pagefind', () => ({ buildPagefind: vi.fn() }));

describe('toggleInstructions', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('hides the map cover text and the search prompt once there are results, and shows them again', () => {
    document.body.innerHTML = '<div id="map-instructions"></div><div id="instructions"></div>';
    const hidden = () => ['map-instructions', 'instructions'].map((id) => document.getElementById(id)!.classList.contains('instructions-hidden'));

    toggleInstructions(true);
    expect(hidden()).toEqual([true, true]);
    toggleInstructions(false);
    expect(hidden()).toEqual([false, false]);
  });

  it('does nothing when the page has neither element', () => {
    expect(() => toggleInstructions(true)).not.toThrow();
  });
});
