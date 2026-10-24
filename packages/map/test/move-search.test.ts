import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { throttleSearch } from '../src/map-controller.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('throttleSearch', () => {
  it('starts at most ceil(duration / ms) + 1 searches during a pan', () => {
    const search = vi.fn();
    const { move } = throttleSearch(search, 150);
    const duration = 1000;
    for (let t = 0; t < duration; t += 16) {
      move();
      vi.advanceTimersByTime(16);
    }
    vi.advanceTimersByTime(200);
    expect(search.mock.calls.length).toBeGreaterThan(3);
    expect(search.mock.calls.length).toBeLessThanOrEqual(Math.ceil(duration / 150) + 1);
  });

  it('searches on the first move at once and on the last move after the wait', () => {
    const search = vi.fn();
    const { move } = throttleSearch(search, 150);
    move();
    expect(search).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(50);
    move();
    expect(search).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('runs once on end even straight after a search, and drops a waiting call', () => {
    const search = vi.fn();
    const { move, end } = throttleSearch(search, 150);
    move();
    vi.advanceTimersByTime(10);
    move();
    end();
    expect(search).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(500);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
