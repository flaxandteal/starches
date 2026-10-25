import { brand, eventName } from '@starches/contracts/runtime';
import type { CoreApi, CoreEventName, CoreEventDetail } from '@starches/contracts/runtime';

interface Slot {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  provided: boolean;
}

/** One instance: a provider registry where the first `provide` per name wins, typed events on `target`. */
export function createSiteInstance({ target = new EventTarget() }: { target?: EventTarget } = {}): CoreApi {
  const slots = new Map<string, Slot>();

  function slot(name: string): Slot {
    let found = slots.get(name);
    if (!found) {
      let resolve!: (value: unknown) => void;
      const promise = new Promise<unknown>((r) => { resolve = r; });
      found = { promise, resolve, provided: false };
      slots.set(name, found);
    }
    return found;
  }

  return {
    provide(name, value) {
      const entry = slot(name);
      if (entry.provided) return;
      entry.provided = true;
      entry.resolve(value);
    },
    has(name) {
      return slots.get(name)?.provided ?? false;
    },
    get<T = unknown>(name: string) {
      return slot(name).promise as Promise<T>;
    },
    on<N extends CoreEventName>(name: N, fn: (detail: CoreEventDetail[N]) => void) {
      const listener = (event: Event) => fn((event as CustomEvent<CoreEventDetail[N]>).detail);
      target.addEventListener(eventName(name), listener);
      return () => target.removeEventListener(eventName(name), listener);
    },
    emit(name, detail) {
      target.dispatchEvent(new CustomEvent(eventName(name), { detail }));
    },
  };
}

// Each page bundle carries its own copy of this module; the global is what they share.
const instanceKey = Symbol.for(`${brand.slug}:instance`);

/** The page's one site instance, created by whichever bundle asks first. */
export function siteInstance(): CoreApi {
  const shared = globalThis as unknown as Record<symbol, CoreApi | undefined>;
  return (shared[instanceKey] ??= createSiteInstance());
}
