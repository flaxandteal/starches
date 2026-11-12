import { eventName } from '@starches/contracts/runtime';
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

let instance: CoreApi | undefined;

/** The page's one site instance, created on first use; it logs every `error` event, since the debug helpers are stripped from production. */
export function siteInstance(): CoreApi {
  if (!instance) {
    instance = createSiteInstance();
    instance.on('error', (error) => console.error(error));
  }
  return instance;
}
