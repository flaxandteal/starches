import { describe, expect, it, vi } from 'vitest';
import { eventName } from '@starches/contracts/runtime';
import { createSiteInstance, siteInstance } from '../src/create-instance.js';

describe('createSiteInstance providers', () => {
  it('resolves a get made after provide', async () => {
    const core = createSiteInstance();
    core.provide('map', 1);
    expect(await core.get('map')).toBe(1);
  });

  it('resolves a get made before provide', async () => {
    const core = createSiteInstance();
    const waiting = core.get('map');
    core.provide('map', 2);
    expect(await waiting).toBe(2);
  });

  it('keeps the first provided value', async () => {
    const core = createSiteInstance();
    core.provide('map', 'first');
    core.provide('map', 'second');
    expect(await core.get('map')).toBe('first');
  });

  it('resolves waiting gets when provided undefined, and ignores a later value', async () => {
    const core = createSiteInstance();
    const waiting = core.get('flatbushManager');
    core.provide('flatbushManager', undefined);
    core.provide('flatbushManager', 'late');
    expect(await waiting).toBeUndefined();
  });
});

describe('createSiteInstance has', () => {
  it('is true only once a name is provided, even if it was asked for first', () => {
    const core = createSiteInstance();
    expect(core.has('map')).toBe(false);
    void core.get('map');
    expect(core.has('map')).toBe(false);
    core.provide('map', undefined);
    expect(core.has('map')).toBe(true);
  });
});

describe('createSiteInstance events', () => {
  const bounds = [0, 1, 2, 3] as never;

  it('delivers the detail under the brand-prefixed type', () => {
    const target = new EventTarget();
    const seen = vi.fn();
    target.addEventListener(eventName('bounds'), (e) => seen((e as CustomEvent).detail));
    createSiteInstance({ target }).emit('bounds', bounds);
    expect(seen).toHaveBeenCalledWith(bounds);
  });

  it('on receives emitted detail', () => {
    const core = createSiteInstance();
    const fn = vi.fn();
    core.on('bounds', fn);
    core.emit('bounds', bounds);
    expect(fn).toHaveBeenCalledWith(bounds);
  });

  it('the function on returns removes the listener', () => {
    const core = createSiteInstance();
    const fn = vi.fn();
    const off = core.on('bounds', fn);
    core.emit('bounds', bounds);
    off();
    core.emit('bounds', bounds);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('siteInstance', () => {
  it('returns one instance per page, so a provide in one bundle is seen by another', async () => {
    siteInstance().provide('map', 'shared');
    expect(siteInstance()).toBe(siteInstance());
    expect(await siteInstance().get('map')).toBe('shared');
  });
});

describe('siteInstance error logging', () => {
  it('logs an error event once and still runs a site listener', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const own = vi.fn();
    const failure = new Error('boom');
    siteInstance().on('error', own);
    siteInstance().emit('error', failure);
    expect(log.mock.calls).toEqual([[failure]]);
    expect(own).toHaveBeenCalledWith(failure);
    log.mockRestore();
  });
});
